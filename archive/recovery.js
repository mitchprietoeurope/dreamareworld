/* Dream Archive — unlocked memories exist in this page's memory only.
 * All keys are validated by the Cloudflare Worker. Do not list protected records here.
 */
(() => {
  "use strict";
  const form = document.querySelector("#recovery-form");
  const field = document.querySelector("#recovery-key");
  const button = document.querySelector("#recover-button");
  const formLabel = form.querySelector('label[for="recovery-key"]');
  const message = document.querySelector("#message");
  const content = document.querySelector("#record-content");
  const recordHeading = document.querySelector("#record-heading");
  const collection = document.querySelector("#recovered-memories");
  const tabs = document.querySelector("#recovered-tabs");
  const API_BASE = window.DREAM_ARCHIVE_API_BASE || "";
  const memories = new Map();
  let activeRecord = null;

  function status(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("error", isError);
  }

  function paragraphList(parent, paragraphs) {
    for (const line of paragraphs || []) {
      if (typeof line !== "string") continue;
      if (/^(I|II|III) — /.test(line)) {
        const heading = document.createElement("h3");
        heading.className = "record-chapter-heading";
        heading.textContent = line;
        parent.appendChild(heading);
        continue;
      }
      if (line === "***") {
        const divider = document.createElement("hr");
        divider.className = "record-memory-break";
        divider.setAttribute("aria-label", "Interrupted memory");
        parent.appendChild(divider);
        continue;
      }
      const p = document.createElement("p");
      p.textContent = line;
      parent.appendChild(p);
    }
  }

  function renderMemory(data) {
    content.replaceChildren();
    recordHeading.textContent = data.record;
    const storyTitle = document.createElement("div");
    storyTitle.className = "record-note-divider record-story-title";
    const heading = document.createElement("h2");
    heading.textContent = data.title || "Recovered Memory";
    storyTitle.appendChild(heading);
    content.appendChild(storyTitle);
    paragraphList(content, data.paragraphs);
    if (Array.isArray(data.archivistNote) && data.archivistNote.length) {
      const divider = document.createElement("div");
      divider.className = "record-note-divider";
      const noteHeading = document.createElement("h2");
      noteHeading.textContent = "ARCHIVIST’S NOTE — " + data.record;
      divider.appendChild(noteHeading);
      content.appendChild(divider);
      paragraphList(content, data.archivistNote);
    }
    content.classList.add("open");
  }

  function selectRecord(record, focusTab = false) {
    const data = memories.get(record);
    if (!data) return;
    if (activeRecord !== record) renderMemory(data);
    activeRecord = record;
    for (const tab of tabs.children) {
      const selected = tab.dataset.record === record;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focusTab) tab.focus();
    }
  }

  function addMemory(data) {
    if (!memories.has(data.record)) {
      memories.set(data.record, data);
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "recovered-tab";
      tab.dataset.record = data.record;
      tab.id = "memory-tab-" + data.record;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", "record-content");
      tab.setAttribute("aria-label", "Record " + data.record + ": " + (data.title || "Recovered Memory"));
      tab.textContent = "#" + data.record;
      tab.addEventListener("click", () => selectRecord(data.record));
      tabs.appendChild(tab);
    }
    collection.hidden = false;
    selectRecord(data.record);
    content.setAttribute("aria-labelledby", "memory-tab-" + data.record);
  }

  tabs.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = [...tabs.querySelectorAll('[role="tab"]')];
    const current = buttons.findIndex(tab => tab.dataset.record === activeRecord);
    if (current < 0 || !buttons.length) return;
    event.preventDefault();
    let next = current;
    if (event.key === "ArrowLeft") next = (current - 1 + buttons.length) % buttons.length;
    if (event.key === "ArrowRight") next = (current + 1) % buttons.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = buttons.length - 1;
    selectRecord(buttons[next].dataset.record, true);
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const key = field.value.trim();
    if (!key || key.length > 64) return status("A valid recovery key is required.", true);
    if (!API_BASE) return status("Archive retrieval is not available yet.", true);
    button.disabled = true;
    status("Searching the archive…");
    try {
      const response = await fetch(API_BASE.replace(/\/$/, "") + "/recover", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({key}),
        cache: "no-store"
      });
      if (response.status === 429) throw new Error("Too many attempts. Please return later.");
      if (response.status === 401 || response.status === 403) throw new Error("Access denied. Recovery key not recognized.");
      if (!response.ok) throw new Error("The archive is temporarily unavailable.");
      const data = await response.json();
      if (!data || !Array.isArray(data.paragraphs) || !/^\d{3}$/.test(data.record)) {
        throw new Error("Invalid archive response.");
      }
      addMemory(data);
      document.querySelector("#archive-eye")?.classList.add("is-closed");
      formLabel.textContent = "RECOVER ANOTHER MEMORY";
      button.textContent = "RECOVER ↗";
      status("ACCESS GRANTED");
      field.value = "";
    } catch (error) {
      status(error.message || "Unable to retrieve record.", true);
    } finally {
      button.disabled = false;
    }
  });
})();