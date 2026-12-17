/* Dream Archive client. The key and stories are checked only by the Cloudflare Worker.
 * No keys, protected records or catalogue of available records belong in this public script.
 */
(() => {
  "use strict";
  const form = document.querySelector("#recovery-form");
  const field = document.querySelector("#recovery-key");
  const button = document.querySelector("#recover-button");
  const message = document.querySelector("#message");
  const content = document.querySelector("#record-content");
  const recordHeading = document.querySelector("#record-heading");
  const API_BASE = window.DREAM_ARCHIVE_API_BASE || "";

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
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    // Normalize outer whitespace only. Internal spacing/case are handled by the Worker.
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
        const h = document.createElement("h2");
        h.textContent = "ARCHIVIST’S NOTE — " + data.record;
        divider.appendChild(h);
        content.appendChild(divider);
        paragraphList(content, data.archivistNote);
      }
      content.classList.add("open");
      form.hidden = true;
      document.querySelector("#archive-eye")?.classList.add("is-closed");
      status("ACCESS GRANTED");
      field.value = "";
    } catch (err) {
      status(err.message || "Unable to retrieve record.", true);
    } finally {
      button.disabled = false;
    }
  });
})();