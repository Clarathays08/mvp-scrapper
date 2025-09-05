"use strict";

const path = require("path");
const express = require("express");
const cors = require("cors");
const fetch = require("node-fetch");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

// Serve static frontend
app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

function truthyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function ensureTrailingSlash(value) {
  if (!truthyString(value)) return value;
  return value.endsWith("/") ? value : `${value}/`;
}

function buildWorkflowPayload(params) {
  const {
    workflowName,
    baseUrl,
    firecrawlApiBase,
    batchSize,
    waitMsBetweenCalls,
    formats,
    firecrawlApiKeyExpressionOrValue,
    sheetsDocIdExpressionOrValue,
    sheetNameExpressionOrValue,
    googleSheetsCredentialNameExpressionOrValue,
  } = params;

  // Inline JS for the Code node. We inject BASE_URL so that host filtering matches input.
  const codeNodeJs = `// Turn Firecrawl /map output into one item per internal URL.\nconst BASE_URL = "${ensureTrailingSlash(
    baseUrl
  )}";\nfunction hostnameOf(u){const m=String(u||"").match(/^https?:\\/\\/([^\\/?#]+)/i);return m?m[1].toLowerCase():""}\nconst baseHost=hostnameOf(BASE_URL);\nconst src=items[0]?.json||{};\nconst raw=Array.isArray(src)?src:(Array.isArray(src.links)?src.links:(Array.isArray(src.urls)?src.urls:[]));\nconst seen=new Set();const out=[];\nfor(const entry of raw){const u=typeof entry==="string"?entry:entry?.url;if(!u)continue;const clean=u.replace(/#.*/,"");if(hostnameOf(clean)!==baseHost)continue;if(seen.has(clean))continue;seen.add(clean);out.push({json:{url:clean}})}\nreturn out;`;

  // Helper to build resource locator style used by n8n for Google Sheets doc/sheet
  const rl = (value) => ({ __rl: true, value, mode: "list" });

  const workflow = {
    name: workflowName,
    settings: {
      saveExecutionProgress: true,
      saveManualExecutions: true,
      saveDataErrorExecution: "all",
      saveDataSuccessExecution: "all",
      executionTimeout: 3600
    },
    nodes: [
      {
        parameters: {
          rule: {
            interval: [{ daysInterval: 7, triggerAtMinute: null }],
          },
        },
        type: "n8n-nodes-base.scheduleTrigger",
        typeVersion: 1.2,
        position: [-32, 0],
        name: "Schedule Trigger",
      },
      {
        parameters: {
          assignments: {
            assignments: [
              { name: "baseUrl", value: ensureTrailingSlash(baseUrl), type: "string" },
              { name: "firecrawlApiBase", value: firecrawlApiBase, type: "string" },
              { name: "batchSize", value: Number(batchSize), type: "number" },
              { name: "waitMsBetweenCalls", value: Number(waitMsBetweenCalls), type: "number" },
              { name: "formats", value: formats, type: "string" },
              { name: "FIRECRAWL_API_KEY", value: firecrawlApiKeyExpressionOrValue, type: "string" },
            ],
          },
          options: {},
        },
        type: "n8n-nodes-base.set",
        typeVersion: 3.4,
        position: [416, 0],
        name: "Edit Fields",
      },
      {
        parameters: {
          method: "POST",
          url: "={{$json.firecrawlApiBase}}/map",
          sendHeaders: true,
          headerParameters: {
            parameters: [
              { name: "Authorization", value: "=Bearer {{ $json.FIRECRAWL_API_KEY }}" },
              { name: "Content-Type", value: "application/json" },
            ],
          },
          sendBody: true,
          specifyBody: "json",
          jsonBody:
            "={\n  \"url\": \"{{$json.baseUrl}}\",\n  \"sitemap\": \"include\",\n  \"ignoreQueryParameters\": true,\n  \"limit\": 5000\n}\n",
          options: {},
        },
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [624, 0],
        name: "HTTP Request",
      },
      {
        parameters: { jsCode: codeNodeJs },
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [1040, 0],
        name: "Code",
      },
      {
        parameters: { options: {} },
        type: "n8n-nodes-base.splitInBatches",
        typeVersion: 3,
        position: [1456, 0],
        name: "Loop Over Items",
      },
      {
        parameters: {
          method: "POST",
          url: "=https://api.firecrawl.dev/v2/scrape",
          sendHeaders: true,
          headerParameters: {
            parameters: [
              { name: "Authorization", value: "=Bearer {{$json.FIRECRAWL_API_KEY}}" },
              { name: "Content-Type", value: "application/json" },
            ],
          },
          sendBody: true,
          bodyParameters: { parameters: [{ name: "url", value: "={{ $json.url }}" }] },
          options: {},
        },
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [1824, 144],
        name: "HTTP Request2",
        retryOnFail: true,
      },
      {
        parameters: {
          operation: "append",
          documentId: rl(sheetsDocIdExpressionOrValue),
          sheetName: rl(sheetNameExpressionOrValue),
          columns: {
            mappingMode: "autoMapInputData",
            value: {
              " data.metadata.creditsUsed": "={{ $json.data.metadata.creditsUsed }}",
              " data.metadata.cachedAt": "={{ $json.data.metadata.cachedAt }}",
              " data.metadata.cacheState": "={{ $json.data.metadata.cacheState }}",
              " data.metadata.proxyUsed": "={{ $json.data.metadata.proxyUsed }}",
              " data.metadata.contentType": "={{ $json.data.metadata.contentType }}",
              " data.metadata.statusCode": "={{ $json.data.metadata.statusCode }}",
              " data.metadata.url": "={{ $json.data.metadata.url }}",
              " data.metadata.sourceURL": "={{ $json.data.metadata.sourceURL }}",
              " data.metadata.scrapeId": "={{ $json.data.metadata.scrapeId }}",
              " data.metadata.ogDescription": "={{ $json.data.metadata.ogDescription }}",
              " data.metadata.twitter:description":
                "={{ $json.data.metadata[\"twitter:description\"] }}",
              " data.metadata.og:title": "={{ $json.data.metadata[\"og:title\"] }}",
              " data.metadata.og:description": "={{ $json.data.metadata[\"og:description\"] }}",
              " data.metadata.language": "={{ $json.data.metadata.language }}",
              " data.metadata.title": "={{ $json.data.metadata.title }}",
              " data.metadata.viewport": "={{ $json.data.metadata.viewport }}",
              " data.metadata.generator": "={{ $json.data.metadata.generator }}",
              " data.metadata.og:url": "={{ $json.data.metadata[\"og:url\"] }}",
              " data.metadata.ogUrl": "={{ $json.data.metadata.ogUrl }}",
              " data.metadata.ogTitle": "={{ $json.data.metadata.ogTitle }}",
              " data.metadata.favicon": "={{ $json.data.metadata.favicon }}",
              " data.metadata.description": "={{ $json.data.metadata.description }}",
              " data.metadata.twitter:title": "={{ $json.data.metadata[\"twitter:title\"] }}",
              " data.markdown": "={{ $json.data.markdown }}",
            },
            matchingColumns: [],
            schema: [],
          },
          options: {},
        },
        type: "n8n-nodes-base.googleSheets",
        typeVersion: 4.7,
        position: [2096, 160],
        name: "Append row in sheet",
        credentials: {
          googleSheetsOAuth2Api: {
            name: googleSheetsCredentialNameExpressionOrValue,
          },
        },
      },
      {
        parameters: { amount: 10 },
        type: "n8n-nodes-base.wait",
        typeVersion: 1.1,
        position: [2304, 160],
        name: "Wait",
      },
      {
        parameters: {},
        type: "n8n-nodes-base.noOp",
        typeVersion: 1,
        position: [1952, -48],
        name: "Replace Me",
      },
      {
        parameters: {
          operation: "delete",
          documentId: rl(sheetsDocIdExpressionOrValue),
          sheetName: rl(sheetNameExpressionOrValue),
          numberToDelete: 1000,
        },
        type: "n8n-nodes-base.googleSheets",
        typeVersion: 4.7,
        position: [176, 0],
        name: "Delete rows or columns from sheet",
        credentials: {
          googleSheetsOAuth2Api: {
            name: googleSheetsCredentialNameExpressionOrValue,
          },
        },
      },
    ],
    connections: {
      "Schedule Trigger": { main: [[{ node: "Delete rows or columns from sheet", type: "main", index: 0 }]] },
      "Edit Fields": { main: [[{ node: "HTTP Request", type: "main", index: 0 }]] },
      "HTTP Request": { main: [[{ node: "Code", type: "main", index: 0 }]] },
      Code: { main: [[{ node: "Loop Over Items", type: "main", index: 0 }]] },
      "Loop Over Items": {
        main: [
          [{ node: "Replace Me", type: "main", index: 0 }],
          [{ node: "HTTP Request2", type: "main", index: 0 }],
        ],
      },
      "HTTP Request2": { main: [[{ node: "Append row in sheet", type: "main", index: 0 }]] },
      "Append row in sheet": { main: [[{ node: "Wait", type: "main", index: 0 }]] },
      Wait: { main: [[{ node: "Loop Over Items", type: "main", index: 0 }]] },
      "Delete rows or columns from sheet": { main: [[{ node: "Edit Fields", type: "main", index: 0 }]] },
    },
  };

  return workflow;
}

app.post("/api/create-workflow", async (req, res) => {
  try {
    const {
      n8nApiBase,
      n8nApiKey,
      name,
      baseUrl,
      firecrawlApiBase,
      batchSize,
      waitMsBetweenCalls,
      formats,
      firecrawlApiKey,
      useEnvFirecrawlKey,
      sheetsDocId,
      useEnvSheetsDocId,
      sheetName,
      useEnvSheetName,
      googleSheetsCredentialName,
      useEnvGoogleSheetsCredentialName,
    } = req.body || {};

    const apiBase = truthyString(n8nApiBase)
      ? n8nApiBase.replace(/\/$/, "")
      : (process.env.N8N_API_BASE || "https://getdarwinai.app.n8n.cloud/api/v1").replace(/\/$/, "");

    const apiKey = truthyString(n8nApiKey) ? n8nApiKey : process.env.N8N_API_KEY;
    if (!truthyString(apiKey)) {
      return res.status(400).json({ error: "Missing n8n API key. Provide n8nApiKey or set N8N_API_KEY in .env" });
    }

    const resolvedName = truthyString(name) ? name : 'Pulpos - Scrapper "ayuda" (API)';
    const resolvedBaseUrl = truthyString(baseUrl) ? baseUrl : "https://ayuda.pulpos.com/";
    const resolvedFirecrawlApiBase = truthyString(firecrawlApiBase) ? firecrawlApiBase : "https://api.firecrawl.dev/v2";
    const resolvedBatchSize = Number.isFinite(Number(batchSize)) ? Number(batchSize) : 50;
    const resolvedWaitMs = Number.isFinite(Number(waitMsBetweenCalls)) ? Number(waitMsBetweenCalls) : 300;
    const resolvedFormats = truthyString(formats) ? formats : "markdown, html";

    const firecrawlKeyExprOrValue = useEnvFirecrawlKey === true || useEnvFirecrawlKey === "true"
      ? "{{FIRECRAWL_API_KEY}}"
      : (truthyString(firecrawlApiKey) ? firecrawlApiKey : (process.env.FIRECRAWL_API_KEY ? process.env.FIRECRAWL_API_KEY : "{{FIRECRAWL_API_KEY}}"));

    const sheetsDocIdExprOrValue = useEnvSheetsDocId === true || useEnvSheetsDocId === "true"
      ? "{{SHEETS_DOC_ID}}"
      : (truthyString(sheetsDocId) ? sheetsDocId : (process.env.SHEETS_DOC_ID ? process.env.SHEETS_DOC_ID : "{{SHEETS_DOC_ID}}"));

    const sheetNameExprOrValue = useEnvSheetName === true || useEnvSheetName === "true"
      ? "{{SHEET_NAME}}"
      : (truthyString(sheetName) ? sheetName : (process.env.SHEET_NAME ? process.env.SHEET_NAME : "{{SHEET_NAME}}"));

    const googleCredNameExprOrValue = useEnvGoogleSheetsCredentialName === true || useEnvGoogleSheetsCredentialName === "true"
      ? "{{GOOGLE_SHEETS_CREDENTIAL_NAME}}"
      : (truthyString(googleSheetsCredentialName) ? googleSheetsCredentialName : (process.env.GOOGLE_SHEETS_CREDENTIAL_NAME ? process.env.GOOGLE_SHEETS_CREDENTIAL_NAME : "{{GOOGLE_SHEETS_CREDENTIAL_NAME}}"));

    const payload = buildWorkflowPayload({
      workflowName: resolvedName,
      baseUrl: resolvedBaseUrl,
      firecrawlApiBase: resolvedFirecrawlApiBase,
      batchSize: resolvedBatchSize,
      waitMsBetweenCalls: resolvedWaitMs,
      formats: resolvedFormats,
      firecrawlApiKeyExpressionOrValue: firecrawlKeyExprOrValue,
      sheetsDocIdExpressionOrValue: sheetsDocIdExprOrValue,
      sheetNameExpressionOrValue: sheetNameExprOrValue,
      googleSheetsCredentialNameExpressionOrValue: googleCredNameExprOrValue,
    });

    // Debug: Log the payload being sent
    console.log("Sending payload to n8n API:", JSON.stringify(payload, null, 2));

    const resp = await fetch(`${apiBase}/workflows`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-N8N-API-KEY": apiKey,
      },
      body: JSON.stringify(payload),
    });

    const text = await resp.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      json = { raw: text };
    }

    // Debug: Log the response
    console.log("n8n API response status:", resp.status);
    console.log("n8n API response body:", text);

    if (!resp.ok) {
      return res.status(resp.status).json({ error: "n8n API error", status: resp.status, data: json });
    }

    return res.json({ ok: true, data: json });
  } catch (err) {
    return res.status(500).json({ error: "Internal error", message: String(err && err.message ? err.message : err) });
  }
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});


