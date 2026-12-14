
    const cursorGlow = document.getElementById("cursorGlow");
    if (cursorGlow && window.matchMedia("(pointer: fine)").matches) {
      document.addEventListener("pointermove", event => {
        cursorGlow.style.setProperty("--cursor-x", `${event.clientX}px`);
        cursorGlow.style.setProperty("--cursor-y", `${event.clientY}px`);
        cursorGlow.classList.add("visible");
      });
      document.addEventListener("pointerleave", () => cursorGlow.classList.remove("visible"));
    }

    function readStoredJson(key, fallback) {
      try {
        const value = JSON.parse(localStorage.getItem(key) || "null");
        return Array.isArray(fallback) ? (Array.isArray(value) ? value : fallback) : (value && typeof value === "object" ? value : fallback);
      } catch {
        localStorage.removeItem(key);
        return fallback;
      }
    }

    let scheduleEvents = readStoredJson("allInOneSchedule", []);
    const calendarHighlights = [
      { id: "us-2026-new-years", title: "New Year's Day", date: "2026-01-01", type: "U.S. federal holiday", allDay: true, builtIn: true },
      { id: "us-2026-mlk-day", title: "Birthday of Martin Luther King, Jr.", date: "2026-01-19", type: "U.S. federal holiday", allDay: true, builtIn: true },
      { id: "us-2026-valentines-day", title: "Valentine's Day", date: "2026-02-14", type: "Observance", allDay: true, builtIn: true },
      { id: "us-2026-washingtons-birthday", title: "Washington's Birthday (Presidents' Day)", date: "2026-02-16", type: "U.S. federal holiday", allDay: true, builtIn: true },
      { id: "us-2026-easter", title: "Easter Sunday", date: "2026-04-05", type: "Observance", allDay: true, builtIn: true },
      { id: "us-2026-memorial-day", title: "Memorial Day", date: "2026-05-25", type: "U.S. federal holiday", allDay: true, builtIn: true },
      { id: "us-2026-mothers-day", title: "Mother's Day", date: "2026-05-10", type: "Observance", allDay: true, builtIn: true },
      { id: "us-2026-juneteenth", title: "Juneteenth National Independence Day", date: "2026-06-19", type: "U.S. federal holiday", allDay: true, builtIn: true },
      { id: "us-2026-fathers-day", title: "Father's Day", date: "2026-06-21", type: "Observance", allDay: true, builtIn: true },
      { id: "us-2026-independence-day", title: "Independence Day", date: "2026-07-03", type: "U.S. federal holiday", notes: "The federal observance is Friday, July 3.", allDay: true, builtIn: true },
      { id: "us-2026-labor-day", title: "Labor Day", date: "2026-09-07", type: "U.S. federal holiday", allDay: true, builtIn: true },
      { id: "us-2026-columbus-day", title: "Columbus Day / Indigenous Peoples' Day", date: "2026-10-12", type: "U.S. federal holiday", notes: "Names and observance may vary by state and locality.", allDay: true, builtIn: true },
      { id: "us-2026-halloween", title: "Halloween", date: "2026-10-31", type: "Observance", allDay: true, builtIn: true },
      { id: "us-2026-veterans-day", title: "Veterans Day", date: "2026-11-11", type: "U.S. federal holiday", allDay: true, builtIn: true },
      { id: "us-2026-thanksgiving", title: "Thanksgiving Day", date: "2026-11-26", type: "U.S. federal holiday", allDay: true, builtIn: true },
      { id: "us-2026-black-friday", title: "Black Friday", date: "2026-11-27", type: "Observance", allDay: true, builtIn: true },
      { id: "us-2026-christmas", title: "Christmas Day", date: "2026-12-25", type: "U.S. federal holiday", allDay: true, builtIn: true }
    ];
    let aiConversation = [];
    let aiRequestPending = false;
    let aiRequestController = null;
    let voiceRecognition = null;
    let voiceListening = false;
    let voiceRepliesEnabled = true;
    let voiceCommandHandled = false;

    function escapeHtml(value) {
      return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
      }[character]));
    }

    function appendAssistantMessage(container, text) {
      const message = document.createElement("div");
      message.className = "ai-message assistant";
      const codeBlock = /```([^\n]*)\n([\s\S]*?)```/g;
      let position = 0;
      let match;
      while ((match = codeBlock.exec(text)) !== null) {
        message.appendChild(document.createTextNode(text.slice(position, match.index)));
        const pre = document.createElement("pre");
        pre.className = "ai-code";
        const code = document.createElement("code");
        code.textContent = match[2];
        pre.appendChild(code);
        message.appendChild(pre);
        position = codeBlock.lastIndex;
      }
      message.appendChild(document.createTextNode(text.slice(position)));
      container.appendChild(message);
      return message;
    }

    function clearAiChat() {
      const messages = document.getElementById("aiMessages");
      if (aiRequestController) aiRequestController.abort();
      aiRequestController = null;
      aiRequestPending = false;
      aiConversation = [];
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      if (voiceRecognition && voiceListening) voiceRecognition.stop();
      document.getElementById("aiSendButton").disabled = false;
      document.getElementById("aiInput").disabled = false;
      messages.innerHTML = '<div class="ai-message assistant">Chat cleared. Ask me a question or share a coding problem.</div>';
    }

    async function sendAiMessage(event) {
      if (event) event.preventDefault();
      if (aiRequestPending) return;
      const input = document.getElementById("aiInput");
      const question = input.value.trim();
      if (!question) return;

      const messages = document.getElementById("aiMessages");
      const userMessage = document.createElement("div");
      userMessage.className = "ai-message user";
      userMessage.textContent = question;
      messages.appendChild(userMessage);
      input.value = "";

      const loading = document.createElement("div");
      loading.className = "ai-message assistant loading";
      loading.textContent = "Nexsora is thinking...";
      messages.appendChild(loading);
      messages.scrollTop = messages.scrollHeight;

      aiRequestPending = true;
      aiRequestController = new AbortController();
      document.getElementById("aiSendButton").disabled = true;
      input.disabled = true;
      const currentController = aiRequestController;
      const requestMessages = [...aiConversation, { role: "user", content: question }].slice(-20);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: requestMessages }),
          signal: currentController.signal
        });
        const responseText = await response.text();
        let result;
        try {
          result = JSON.parse(responseText);
        } catch {
          throw new Error(`The AI server returned an invalid response (HTTP ${response.status}). Check the backend console and try again.`);
        }
        if (!response.ok) throw new Error(result.error || `The AI service returned status ${response.status}.`);
        if (typeof result.answer !== "string" || !result.answer.trim()) {
          throw new Error("The AI service returned an empty answer. Please try again.");
        }

        if (aiRequestController !== currentController) return;
        aiConversation = [...requestMessages, { role: "assistant", content: result.answer }].slice(-20);
        loading.remove();
        appendAssistantMessage(messages, result.answer);
        messages.scrollTop = messages.scrollHeight;
        speakAiResponse(result.answer);
      } catch (error) {
        if (error.name !== "AbortError" && aiRequestController === currentController) {
          loading.remove();
          const errorMessage = document.createElement("div");
          errorMessage.className = "ai-message assistant";
          errorMessage.textContent = `I couldn't get an answer: ${error.message} Check that the local AI server is running and configured, then try again.`;
          messages.appendChild(errorMessage);
          messages.scrollTop = messages.scrollHeight;
        }
      } finally {
        if (aiRequestController === currentController) {
          aiRequestController = null;
          aiRequestPending = false;
          document.getElementById("aiSendButton").disabled = false;
          input.disabled = false;
          input.focus();
        }
      }
    }

    async function checkAiStatus() {
      const status = document.getElementById("aiStatus");
      if (window.location.protocol === "file:") {
        status.textContent = "● Start the local server to use AI";
        status.classList.add("setup-needed");
        return;
      }
      try {
        const response = await fetch("/api/health");
        const result = await response.json();
        if (!response.ok || !result.ready) throw new Error("AI setup needed");
        const providerName = result.provider === "openrouter" ? "OpenRouter" : result.provider === "gemini" ? "Google Gemini" : "OpenAI";
        status.textContent = `● ${providerName} connected`;
        status.classList.remove("setup-needed");
      } catch (error) {
        status.textContent = "● AI setup needed";
        status.classList.add("setup-needed");
      }
    }

    function toggleAiSpeech() {
      voiceRepliesEnabled = !voiceRepliesEnabled;
      const button = document.getElementById("aiSpeechToggle");
      button.textContent = voiceRepliesEnabled ? "🔊" : "🔇";
      button.classList.toggle("muted", !voiceRepliesEnabled);
      button.setAttribute("aria-label", voiceRepliesEnabled ? "Mute spoken responses" : "Enable spoken responses");
      button.title = voiceRepliesEnabled ? "Mute spoken responses" : "Enable spoken responses";
      if (!voiceRepliesEnabled && "speechSynthesis" in window) window.speechSynthesis.cancel();
    }

    function openVoiceAssistant() {
      showSection("assistant");
      const input = document.getElementById("aiInput");
      input.focus();
      toggleVoiceInput(true);
    }

    function speakAiResponse(text) {
      if (!voiceRepliesEnabled || !("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1;
      utterance.pitch = 1;
      window.speechSynthesis.speak(utterance);
    }

    function processVoiceCommand(rawText) {
      const text = rawText.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\b(hey|hi|ok|okay)\b\s*/g, "").replace(/\bnexsora\b\s*/g, "").replace(/\s+/g, " ").trim();
      if (!text) return false;

      const matchesAny = phrases => phrases.some(phrase =>
        text === phrase ||
        text === `open ${phrase}` ||
        text === `go to ${phrase}` ||
        text === `show ${phrase}` ||
        text === `navigate to ${phrase}`
      );

      const navigation = [
        ["dashboard", "home", "dashboard"],
        ["projects", "projects"],
        ["tasks", "tasks", "my tasks"],
        ["calendar", "calendar", "schedule"],
        ["assistant", "assistant", "ai assistant", "chat"],
        ["contacts", "contacts", "contact"]
      ];

      for (const [section, ...phrases] of navigation) {
        if (matchesAny(phrases)) {
          showSection(section);
          document.getElementById("aiInput").value = "";
          showToast(`Opened ${section}`);
          voiceCommandHandled = true;
          return true;
        }
      }

      if (text === "clear chat" || text === "clear the chat") {
        clearAiChat();
        showToast("Chat cleared");
        voiceCommandHandled = true;
        return true;
      }
      if (matchesAny(["notifications", "notification"]) ||
          text === "open notifications" ||
          text === "open notification") {
        const panel = document.getElementById("notificationPanel");
        const button = document.getElementById("notificationButton");
        panel.classList.remove("hidden");
        button.setAttribute("aria-expanded", "true");
        showToast("Notifications opened");
        voiceCommandHandled = true;
        return true;
      }
      if (text === "close notifications" || text === "hide notifications") {
        document.getElementById("notificationPanel").classList.add("hidden");
        document.getElementById("notificationButton").setAttribute("aria-expanded", "false");
        showToast("Notifications closed");
        voiceCommandHandled = true;
        return true;
      }
      if (text === "mark notifications read" || text === "mark all notifications as read" || text === "read all notifications") {
        markAllNotificationsRead();
        voiceCommandHandled = true;
        return true;
      }
      if (text === "open task" || text === "open tasks" || text === "go to my tasks" || text === "show my tasks") {
        showSection("tasks");
        showToast("Opened tasks");
        voiceCommandHandled = true;
        return true;
      }
      if (text === "open calendar" || text === "show calendar" || text === "go to schedule") {
        showSection("calendar");
        showToast("Opened calendar");
        voiceCommandHandled = true;
        return true;
      }
      if (text === "stop listening" || text === "stop voice" || text === "stop microphone") {
        if (voiceRecognition && voiceListening) voiceRecognition.stop();
        showToast("Voice listening stopped");
        voiceCommandHandled = true;
        return true;
      }
      if (text === "mute voice" || text === "mute voice replies" || text === "turn off voice") {
        if (voiceRepliesEnabled) toggleAiSpeech();
        showToast("Voice replies muted");
        voiceCommandHandled = true;
        return true;
      }
      if (text === "enable voice" || text === "enable voice replies" || text === "turn on voice") {
        if (!voiceRepliesEnabled) toggleAiSpeech();
        showToast("Voice replies enabled");
        voiceCommandHandled = true;
        return true;
      }
      if (text === "voice commands" || text === "help" || text === "what can i say") {
        showToast("Try: Open projects, open notifications, clear chat, or mute voice");
        voiceCommandHandled = true;
        return true;
      }
      return false;
    }

    function toggleVoiceInput(forceStart) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      const micButton = document.getElementById("aiMicButton");
      if (!SpeechRecognition) {
        showToast("Voice input is not supported by this browser");
        return;
      }
      if (voiceListening && !forceStart) {
        voiceRecognition.stop();
        return;
      }
      if (voiceListening && forceStart) return;

      voiceRecognition = new SpeechRecognition();
      voiceRecognition.continuous = false;
      voiceRecognition.interimResults = true;
      voiceRecognition.lang = "en-US";
      voiceCommandHandled = false;

      voiceRecognition.onstart = () => {
        voiceListening = true;
        micButton.classList.add("listening");
        const globalButton = document.getElementById("globalVoiceButton");
        if (globalButton) globalButton.classList.add("listening");
        micButton.setAttribute("aria-label", "Stop voice input");
        micButton.title = "Stop voice input";
      };
      voiceRecognition.onresult = event => {
        let finalTranscript = "";
        let interimTranscript = "";
        for (let index = event.resultIndex; index < event.results.length; index++) {
          const transcript = event.results[index][0].transcript;
          if (event.results[index].isFinal) finalTranscript += transcript;
          else interimTranscript += transcript;
        }
        const transcript = (finalTranscript || interimTranscript).trim();
        document.getElementById("aiInput").value = transcript;

        if (finalTranscript) {
          const question = finalTranscript.trim();
          if (question && !processVoiceCommand(question)) {
            voiceCommandHandled = true;
            sendAiMessage();
          }
        }
      };
      voiceRecognition.onend = () => {
        voiceListening = false;
        micButton.classList.remove("listening");
        const globalButton = document.getElementById("globalVoiceButton");
        if (globalButton) globalButton.classList.remove("listening");
        micButton.setAttribute("aria-label", "Start voice input");
        micButton.title = "Start voice input";
        const question = document.getElementById("aiInput").value.trim();
        if (question && !voiceCommandHandled && !processVoiceCommand(question)) sendAiMessage();
      };
      voiceRecognition.onerror = event => {
        voiceListening = false;
        micButton.classList.remove("listening");
        const globalButton = document.getElementById("globalVoiceButton");
        if (globalButton) globalButton.classList.remove("listening");
        micButton.setAttribute("aria-label", "Start voice input");
        const messages = { "not-allowed": "Microphone permission was denied", "no-speech": "No speech was detected", "network": "Voice recognition network error" };
        showToast(messages[event.error] || "Voice input could not start");
      };
      voiceRecognition.onnomatch = () => showToast("I couldn't understand that. Please repeat it.");
      try {
        voiceRecognition.start();
      } catch (error) {
        voiceListening = false;
        micButton.classList.remove("listening");
        showToast("Microphone is already busy. Please try again.");
      }
    }

    function showSection(sectionId) {
      document.querySelectorAll(".content .section").forEach(section => section.classList.add("hidden"));
      const target = document.getElementById(sectionId);
      if (target) target.classList.remove("hidden");
      document.querySelectorAll(".nav-button").forEach(button => {
        const isCurrent = button.dataset.section === sectionId;
        button.classList.toggle("active", isCurrent);
        if (isCurrent) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      });
      if (sectionId === "calendar") renderSchedule();
    }

    function localDateString(date) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      return year + "-" + month + "-" + day;
    }

    function submitContact(event) {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }

      const submission = {
        name: document.getElementById("contactName").value.trim(),
        email: document.getElementById("contactEmail").value.trim(),
        phone: document.getElementById("contactPhone").value.trim(),
        topic: document.getElementById("contactTopic").value,
        message: document.getElementById("contactMessage").value.trim(),
        submittedAt: new Date().toISOString()
      };

      const submissions = readStoredJson("allInOneContactSubmissions", []);
      submissions.unshift(submission);
      localStorage.setItem("allInOneContactSubmissions", JSON.stringify(submissions.slice(0, 50)));

      form.reset();
      showToast("Details saved locally. This demo is not connected to an email service.");
    }

    function addScheduleEvent(event) {
      event.preventDefault();
      const title = document.getElementById("scheduleTitle").value.trim();
      const date = document.getElementById("scheduleDate").value;
      const time = document.getElementById("scheduleTime").value;
      const type = document.getElementById("scheduleType").value;
      const notes = document.getElementById("scheduleNote").value.trim();
      if (!title || !date || !time || date < localDateString(new Date())) {
        showToast("Add an event name, a valid date, and a time.");
        return;
      }

      scheduleEvents.push({ id: Date.now(), title, date, time, type, notes });
      localStorage.setItem("allInOneSchedule", JSON.stringify(scheduleEvents));
      document.getElementById("scheduleForm").reset();
      document.getElementById("scheduleDate").value = localDateString(new Date());
      renderSchedule();
      showToast("Event added to your schedule.");
    }

    function removeScheduleEvent(eventId) {
      scheduleEvents = scheduleEvents.filter(item => item.id !== Number(eventId));
      localStorage.setItem("allInOneSchedule", JSON.stringify(scheduleEvents));
      renderSchedule();
      showToast("Event removed from your schedule.");
    }

    function renderSchedule() {
      const today = localDateString(new Date());
      const filter = document.getElementById("agendaFilter").value;
      const sorted = [...scheduleEvents, ...calendarHighlights]
        .filter(item => filter === "all" || (filter === "today" ? item.date === today : item.date >= today))
        .sort((a, b) => (a.date + (a.time || "00:00")).localeCompare(b.date + (b.time || "00:00")));

      document.getElementById("agendaCount").textContent =
        sorted.length + " event" + (sorted.length === 1 ? "" : "s");
      document.getElementById("agendaList").innerHTML = sorted.length
        ? sorted.map(item => {
          const date = new Date(item.date + "T00:00:00");
          const dateLabel = item.date === today ? "Today" : date.toLocaleDateString("en-US", { weekday: "short", month: "short" });
          const time = item.allDay ? "All day" : new Date("1970-01-01T" + item.time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
          return `
            <article class="agenda-item${item.builtIn ? " holiday" : ""}">
              <div class="agenda-date">${dateLabel}<strong>${date.getDate()}</strong></div>
              <div class="agenda-details">
                <strong>${escapeHtml(item.title)}</strong>
                <small>${time} · ${escapeHtml(item.type)}</small>
                ${item.notes ? `<p class="agenda-note">${escapeHtml(item.notes)}</p>` : ""}
              </div>
              ${item.builtIn ? "" : `<button class="agenda-delete" type="button" aria-label="Remove ${escapeHtml(item.title)}" title="Remove event" onclick="removeScheduleEvent(${Number(item.id)})">×</button>`}
            </article>`;
        }).join("")
        : `<div class="agenda-empty">${filter === "today" ? "Nothing planned for today yet." : "Your schedule is clear. Add an event to get started."}</div>`;
    }

    function toggleTask(input) {
      input.closest(".task").classList.toggle("done", input.checked);
    }

    function filterContent() {
      const query = document.getElementById("globalSearch").value.trim().toLowerCase();
      document.querySelectorAll(".searchable").forEach(item => {
        item.style.display = !query || item.textContent.toLowerCase().includes(query) ? "" : "none";
      });
    }

    function showToast(message) {
      const toast = document.getElementById("toast");
      toast.textContent = message;
      toast.classList.add("visible");
      clearTimeout(window.allInOneToast);
      window.allInOneToast = setTimeout(() => toast.classList.remove("visible"), 2800);
    }

    const defaultSettings = {
      theme: "light",
      font: "medium",
      accent: "#315f7d",
      name: "Jordan Davis",
      compact: false,
      motion: false,
      badge: true,
      voice: true
    };

    let workspaceSettings = { ...defaultSettings, ...readStoredJson("nexsoraSettings", {}) };

    function openSettings() {
      document.getElementById("settingsTheme").value = workspaceSettings.theme;
      document.getElementById("settingsFont").value = workspaceSettings.font;
      document.getElementById("settingsName").value = workspaceSettings.name;
      document.getElementById("settingsCompact").checked = workspaceSettings.compact;
      document.getElementById("settingsMotion").checked = workspaceSettings.motion;
      document.getElementById("settingsBadge").checked = workspaceSettings.badge;
      document.getElementById("settingsVoice").checked = workspaceSettings.voice;
      document.querySelectorAll(".accent-option").forEach(button => {
        button.classList.toggle("active", button.dataset.accent.toLowerCase() === workspaceSettings.accent.toLowerCase());
      });
      document.getElementById("settingsBackdrop").classList.remove("hidden");
    }

    function closeSettings(event) {
      if (event && event.target !== event.currentTarget) return;
      document.getElementById("settingsBackdrop").classList.add("hidden");
    }

    function saveSettings() {
      workspaceSettings = {
        theme: document.getElementById("settingsTheme").value,
        font: document.getElementById("settingsFont").value,
        accent: document.querySelector(".accent-option.active")?.dataset.accent || defaultSettings.accent,
        name: document.getElementById("settingsName").value.trim() || "Jordan Davis",
        compact: document.getElementById("settingsCompact").checked,
        motion: document.getElementById("settingsMotion").checked,
        badge: document.getElementById("settingsBadge").checked,
        voice: document.getElementById("settingsVoice").checked
      };
      localStorage.setItem("nexsoraSettings", JSON.stringify(workspaceSettings));
      applySettings();
      closeSettings();
      showToast("Workspace settings saved");
    }

    function resetSettings() {
      workspaceSettings = { ...defaultSettings };
      localStorage.removeItem("nexsoraSettings");
      applySettings();
      openSettings();
      showToast("Settings reset to default");
    }

    function applySettings() {
      document.body.classList.toggle("nexsora-dark", workspaceSettings.theme === "dark");
      document.body.classList.toggle("nexsora-compact", workspaceSettings.compact);
      document.body.classList.toggle("nexsora-no-motion", workspaceSettings.motion);
      document.documentElement.style.setProperty("--blue", workspaceSettings.accent);
      document.documentElement.style.setProperty("--blue-dark", workspaceSettings.accent);
      document.body.style.fontSize = workspaceSettings.font === "small" ? "14px" : workspaceSettings.font === "large" ? "18px" : "16px";

      const profileName = document.querySelector(".profile strong");
      if (profileName) profileName.textContent = workspaceSettings.name;
      const avatar = document.querySelector(".profile .avatar");
      if (avatar) avatar.textContent = workspaceSettings.name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase();

      document.getElementById("notificationBadge").hidden = !workspaceSettings.badge;
      if (workspaceSettings.voice !== voiceRepliesEnabled) toggleAiSpeech();
    }

    function toggleNotifications() {
      const panel = document.getElementById("notificationPanel");
      const button = document.getElementById("notificationButton");
      const isOpen = !panel.classList.contains("hidden");
      panel.classList.toggle("hidden", isOpen);
      button.setAttribute("aria-expanded", String(!isOpen));
    }

    function markAllNotificationsRead() {
      document.querySelectorAll("[data-notification]").forEach(item => item.classList.remove("unread"));
      const badge = document.getElementById("notificationBadge");
      if (badge) badge.hidden = true;
      document.getElementById("notificationDetail").classList.add("hidden");
      showToast("All notifications marked as read");
    }

    function openNotification(button) {
      button.classList.remove("unread");
      const detail = document.getElementById("notificationDetail");
      detail.innerHTML =
        "<strong>" + escapeHtml(button.dataset.title) + "</strong>" +
        "<p>" + escapeHtml(button.dataset.message) + "</p>";
      detail.classList.remove("hidden");

      const unreadCount = document.querySelectorAll("[data-notification].unread").length;
      const badge = document.getElementById("notificationBadge");
      if (badge) {
        badge.hidden = unreadCount === 0;
        badge.textContent = String(unreadCount);
      }
    }

    function handleDemoLogin(event) {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.reportValidity()) return;
      form.reset();
      enterNexsora();
    }

    function enterNexsora() {
      const intro = document.getElementById("introScreen");
      const workspace = document.getElementById("workspace");
      if (!intro || intro.classList.contains("leaving")) return;
      intro.classList.add("leaving");
      workspace.classList.remove("hidden");
      setTimeout(() => intro.remove(), 650);
    }

    document.getElementById("dateLabel").textContent =
      new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    document.getElementById("scheduleDate").min = localDateString(new Date());
    document.getElementById("scheduleDate").value = localDateString(new Date());
    checkAiStatus();

    document.addEventListener("keydown", event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.getElementById("globalSearch").focus();
      }
      if (event.altKey && event.key.toLowerCase() === "v") {
        event.preventDefault();
        openVoiceAssistant();
      }
      if (event.key === "Escape") {
        closeSettings();
        document.getElementById("notificationPanel").classList.add("hidden");
        document.getElementById("notificationButton").setAttribute("aria-expanded", "false");
      }
    });

    document.getElementById("aiInput").addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        event.currentTarget.form.requestSubmit();
      }
    });

    document.addEventListener("click", event => {
      const notificationWrap = document.querySelector(".notification-wrap");
      if (notificationWrap && !notificationWrap.contains(event.target)) {
        document.getElementById("notificationPanel").classList.add("hidden");
        document.getElementById("notificationButton").setAttribute("aria-expanded", "false");
      }
      const accentButton = event.target.closest(".accent-option");
      if (accentButton) {
        document.querySelectorAll(".accent-option").forEach(button => button.classList.remove("active"));
        accentButton.classList.add("active");
      }
    });

    applySettings();
    renderSchedule();
  