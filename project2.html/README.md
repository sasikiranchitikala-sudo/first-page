# Nexsora

## Run the AI assistant locally

The assistant uses OpenRouter by default through a local Python server. OpenAI and Google Gemini are also supported. API keys stay in the server's `.env` file and are never sent to the browser.

1. Install Python 3.10 or later.
2. In PowerShell, open this folder and install the backend dependency:

   ```powershell
   cd "C:\path\to\project2.html"
   python -m pip install -r requirements.txt
   ```

3. Open the private settings file. If it does not exist, create it from the example:

   ```powershell
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   notepad .env
   ```

4. Keep `AI_PROVIDER=openrouter` and paste your OpenRouter API key after `OPENROUTER_API_KEY=`. Optionally change `OPENROUTER_MODEL` to a model available to your OpenRouter account. Keep `.env` private; do not share or commit it. API usage may incur charges on your provider account.
5. Start the backend and static frontend together:

   ```powershell
   python server.py
   ```

6. Open <http://127.0.0.1:8000/> in your browser. Keep the server running while using the AI assistant. Press `Ctrl+C` in PowerShell to stop it.

OpenRouter defaults to `openai/gpt-4o-mini`. To use another provider instead, set `AI_PROVIDER=openai` or `AI_PROVIDER=gemini` and configure the corresponding API key and optional model (`OPENAI_API_KEY`/`OPENAI_MODEL` or `GEMINI_API_KEY`/`GEMINI_MODEL`). Restart the server after changing `.env`. The assistant can respond across many subjects, including programming, but AI answers can be incorrect and generated code should be tested. The included server is for local development, not public production hosting.

The sign-in screen is a visual demo only: a fictional valid email and any non-empty password opens the workspace, and credentials are not sent or stored. It does not provide account security; add server-side authentication before using the site for private accounts or public hosting.
