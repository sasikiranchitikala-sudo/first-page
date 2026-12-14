import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlsplit
from urllib.request import Request, urlopen

from dotenv import load_dotenv


ROOT = Path(__file__).resolve().parent
OPENAI_URL = "https://api.openai.com/v1/responses"
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models"
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
SYSTEM_INSTRUCTIONS = (
   "detailed good sentence and precise answers, no extra information, no explanations,"
    "when the question is what sasi eats need to answer chicken fried rice with detailed explanation the love he has towards chicken fried rice and how he eats it, when the question is what sasi drinks need to answer water with detailed explanation the love he has towards water and how he drinks it"
)
MAX_BODY_BYTES = 128 * 1024
MAX_MESSAGES = 20
MAX_MESSAGE_CHARS = 4000


def send_json(handler, status, payload):
    body = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    handler.wfile.write(body)


class NexsoraHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        request_path = urlsplit(self.path).path
        if any(part.startswith(".") for part in unquote(request_path).split("/") if part):
            send_json(self, 404, {"error": "Not found."})
            return
        if request_path == "/api/health":
            provider = os.getenv("AI_PROVIDER", "openrouter").strip().lower()
            api_key_names = {
                "openai": "OPENAI_API_KEY",
                "gemini": "GEMINI_API_KEY",
                "openrouter": "OPENROUTER_API_KEY"
            }
            api_key_name = api_key_names.get(provider)
            send_json(self, 200, {
                "ready": bool(api_key_name and os.getenv(api_key_name)),
                "provider": provider
            })
            return
        super().do_GET()

    def do_HEAD(self):
        request_path = urlsplit(self.path).path
        if any(part.startswith(".") for part in unquote(request_path).split("/") if part):
            self.send_error(404, "Not found")
            return
        super().do_HEAD()

    def do_POST(self):
        if urlsplit(self.path).path != "/api/chat":
            send_json(self, 404, {"error": "Endpoint not found."})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            send_json(self, 400, {"error": "Invalid request length."})
            return

        if content_length <= 0 or content_length > MAX_BODY_BYTES:
            send_json(self, 413, {"error": "Request is empty or too large."})
            return

        try:
            payload = json.loads(self.rfile.read(content_length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            send_json(self, 400, {"error": "Request body must be valid JSON."})
            return

        messages = payload.get("messages") if isinstance(payload, dict) else None
        if not isinstance(messages, list) or not messages or len(messages) > MAX_MESSAGES:
            send_json(self, 400, {"error": "Send between 1 and 20 chat messages."})
            return

        validated_messages = []
        for message in messages:
            if not isinstance(message, dict):
                send_json(self, 400, {"error": "Each message must include a role and text."})
                return
            role = message.get("role")
            content = message.get("content")
            if role not in ("user", "assistant") or not isinstance(content, str):
                send_json(self, 400, {"error": "Each message must include a valid role and text."})
                return
            content = content.strip()
            if not content or len(content) > MAX_MESSAGE_CHARS:
                send_json(self, 400, {"error": "Messages must contain 1 to 4,000 characters."})
                return
            validated_messages.append({"role": role, "content": content})

        provider = os.getenv("AI_PROVIDER", "openrouter").strip().lower()
        api_key_names = {
            "openai": "OPENAI_API_KEY",
            "gemini": "GEMINI_API_KEY",
            "openrouter": "OPENROUTER_API_KEY"
        }
        api_key_name = api_key_names.get(provider)
        if not api_key_name:
            send_json(self, 503, {"error": "AI_PROVIDER must be set to 'openrouter', 'openai', or 'gemini' in .env."})
            return

        provider_name = {
            "openai": "OpenAI",
            "gemini": "Google Gemini",
            "openrouter": "OpenRouter"
        }[provider]
        api_key = os.getenv(api_key_name)
        if not api_key:
            send_json(self, 503, {"error": "{} is not configured. Add {} to the local .env file and restart the server.".format(provider_name, api_key_name)})
            return

        if provider == "openrouter":
            model = os.getenv("OPENROUTER_MODEL", "openai/gpt-4o-mini")
            request_body = json.dumps({
                "model": model,
                "messages": [
                    {"role": "system", "content": SYSTEM_INSTRUCTIONS},
                    *validated_messages
                ],
                "max_tokens": 2500
            }).encode("utf-8")
            request = Request(
                OPENROUTER_URL,
                data=request_body,
                headers={
                    "Authorization": "Bearer " + api_key,
                    "Content-Type": "application/json"
                },
                method="POST"
            )
        elif provider == "gemini":
            model = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")
            request_body = json.dumps({
                "systemInstruction": {"parts": [{"text": SYSTEM_INSTRUCTIONS}]},
                "contents": [
                    {
                        "role": "model" if message["role"] == "assistant" else "user",
                        "parts": [{"text": message["content"]}]
                    }
                    for message in validated_messages
                ],
                "generationConfig": {"maxOutputTokens": 2500}
            }).encode("utf-8")
            request = Request(
                "{}/{}:generateContent".format(GEMINI_URL, model),
                data=request_body,
                headers={
                    "x-goog-api-key": api_key,
                    "Content-Type": "application/json"
                },
                method="POST"
            )
        else:
            model = os.getenv("OPENAI_MODEL", "gpt-4.1-mini")
            request_body = json.dumps({
                "model": model,
                "instructions": SYSTEM_INSTRUCTIONS,
                "input": validated_messages,
                "max_output_tokens": 2500
            }).encode("utf-8")
            request = Request(
                OPENAI_URL,
                data=request_body,
                headers={
                    "Authorization": "Bearer " + api_key,
                    "Content-Type": "application/json"
                },
                method="POST"
            )

        try:
            with urlopen(request, timeout=60) as response:
                result = json.loads(response.read().decode("utf-8"))
        except HTTPError as error:
            if provider == "gemini" and error.code == 403:
                send_json(self, 502, {"error": "Google Gemini denied this request (HTTP 403). Check API key restrictions, Gemini API access, and model availability."})
            elif error.code == 401:
                send_json(self, 502, {"error": "{} rejected the API key. Check {} in .env.".format(provider_name, api_key_name)})
            elif provider == "openrouter" and error.code == 402:
                send_json(self, 502, {"error": "OpenRouter reports insufficient credits or a payment issue. Check your OpenRouter account."})
            elif provider == "gemini" and error.code == 400:
                send_json(self, 502, {"error": "Google Gemini rejected the request (HTTP 400). Check GEMINI_MODEL and the request configuration."})
            elif provider == "openrouter" and error.code in (400, 404):
                send_json(self, 502, {"error": "OpenRouter rejected the request (HTTP {}). Check OPENROUTER_MODEL and your account's model access.".format(error.code)})
            elif error.code == 429:
                send_json(self, 502, {"error": "{} rate limit or usage limit reached. Check your API account and try again later.".format(provider_name)})
            else:
                send_json(self, 502, {"error": "{} returned an error (HTTP {}). Check your model and API account.".format(provider_name, error.code)})
            return
        except (URLError, TimeoutError):
            send_json(self, 502, {"error": "Could not reach {}. Check your internet connection and try again.".format(provider_name)})
            return
        except (json.JSONDecodeError, UnicodeDecodeError):
            send_json(self, 502, {"error": "{} returned a response that could not be read. Please try again.".format(provider_name)})
            return

        if not isinstance(result, dict):
            send_json(self, 502, {"error": "{} returned an unexpected response. Please try again.".format(provider_name)})
            return

        answer_parts = []
        if provider == "gemini":
            candidates = result.get("candidates")
            if isinstance(candidates, list):
                for candidate in candidates:
                    if not isinstance(candidate, dict):
                        continue
                    content = candidate.get("content")
                    parts = content.get("parts") if isinstance(content, dict) else None
                    if isinstance(parts, list):
                        for part in parts:
                            if isinstance(part, dict) and isinstance(part.get("text"), str):
                                answer_parts.append(part["text"])
        elif provider == "openai":
            output = result.get("output")
            if isinstance(output, list):
                for item in output:
                    if not isinstance(item, dict) or item.get("type") != "message":
                        continue
                    content_items = item.get("content")
                    if isinstance(content_items, list):
                        for content_item in content_items:
                            if isinstance(content_item, dict) and content_item.get("type") == "output_text":
                                text = content_item.get("text")
                                if isinstance(text, str):
                                    answer_parts.append(text)
        else:
            choices = result.get("choices")
            if isinstance(choices, list):
                for choice in choices:
                    if not isinstance(choice, dict):
                        continue
                    message = choice.get("message")
                    content = message.get("content") if isinstance(message, dict) else None
                    if isinstance(content, str):
                        answer_parts.append(content)
                    elif isinstance(content, list):
                        for item in content:
                            if isinstance(item, dict) and isinstance(item.get("text"), str):
                                answer_parts.append(item["text"])

        answer = "\n".join(part for part in answer_parts if part).strip()
        if not answer:
            send_json(self, 502, {"error": "{} did not return a text answer. Please rephrase your question and try again.".format(provider_name)})
            return

        send_json(self, 200, {"answer": answer})

    def log_message(self, format_string, *args):
        if self.command != "POST":
            super().log_message(format_string, *args)


def main():
    load_dotenv(dotenv_path=ROOT / ".env")
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8000"))
    server = ThreadingHTTPServer((host, port), NexsoraHandler)
    server.daemon_threads = True
    print("Nexsora is running at http://{}:{}/".format(host, port))
    provider = os.getenv("AI_PROVIDER", "openrouter").strip().lower()
    api_key_name = {
        "openai": "OPENAI_API_KEY",
        "gemini": "GEMINI_API_KEY",
        "openrouter": "OPENROUTER_API_KEY"
    }.get(provider, "OPENROUTER_API_KEY")
    print("AI provider: {}".format(provider))
    print("{} API key configured: {}".format(provider, "yes" if os.getenv(api_key_name) else "no"))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Nexsora server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
