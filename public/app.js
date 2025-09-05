/* global fetch */
(function () {
  const form = document.getElementById("workflow-form");
  const statusEl = document.getElementById("status");
  const resultEl = document.getElementById("result");

  function setStatus(message, type) {
    statusEl.textContent = message || "";
    statusEl.className = `status ${type || ""}`;
  }

  function showResult(obj) {
    resultEl.textContent = JSON.stringify(obj, null, 2);
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    setStatus("Creating workflow...", "loading");
    showResult({});

    const body = {
      n8nApiBase: document.getElementById("n8nApiBase").value.trim(),
      n8nApiKey: document.getElementById("n8nApiKey").value.trim(),
      name: document.getElementById("name").value.trim(),
      baseUrl: document.getElementById("baseUrl").value.trim(),
      firecrawlApiBase: document.getElementById("firecrawlApiBase").value.trim(),
      batchSize: document.getElementById("batchSize").value,
      waitMsBetweenCalls: document.getElementById("waitMsBetweenCalls").value,
      formats: document.getElementById("formats").value.trim(),
      firecrawlApiKey: document.getElementById("firecrawlApiKey").value.trim(),
      useEnvFirecrawlKey: document.getElementById("useEnvFirecrawlKey").checked,
      sheetsDocId: document.getElementById("sheetsDocId").value.trim(),
      useEnvSheetsDocId: document.getElementById("useEnvSheetsDocId").checked,
      sheetName: document.getElementById("sheetName").value.trim(),
      useEnvSheetName: document.getElementById("useEnvSheetName").checked,
      googleSheetsCredentialName: document.getElementById("googleSheetsCredentialName").value.trim(),
      useEnvGoogleSheetsCredentialName: document.getElementById("useEnvGoogleSheetsCredentialName").checked,
    };

    try {
      const resp = await fetch("/api/create-workflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setStatus(`Error: ${resp.status}`, "error");
        showResult(data);
      } else {
        setStatus("Workflow created successfully!", "success");
        showResult(data);
      }
    } catch (err) {
      setStatus("Network or server error", "error");
      showResult({ error: String(err && err.message ? err.message : err) });
    }
  });
})();


