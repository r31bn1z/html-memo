const statusEl = () => document.querySelector("#status");
const whoEl = () => document.querySelector("#who");

function setStatus(message, kind) {
  const el = statusEl();
  if (!el) {
    return;
  }
  el.textContent = message;
  if (kind) {
    el.dataset.kind = kind;
  } else {
    delete el.dataset.kind;
  }
}

async function readError(response) {
  try {
    const body = await response.json();
    if (body && typeof body.error === "string") {
      return body.error;
    }
  } catch {
    // ignore non-JSON
  }
  return `リクエストに失敗しました（${response.status}）`;
}

async function loadWho() {
  const el = whoEl();
  if (!el) {
    return;
  }
  try {
    const response = await fetch("/api/me");
    if (!response.ok) {
      return;
    }
    const body = await response.json();
    el.textContent = body.email ? body.email : "ローカル（Access 未接続）";
  } catch {
    el.textContent = "";
  }
}

function formatBytes(size) {
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString("ja-JP");
}

export async function bootList() {
  await loadWho();
  const table = document.querySelector("#table");
  const tbody = table?.querySelector("tbody");
  const empty = document.querySelector("#empty");
  const more = document.querySelector("#more");
  if (!table || !tbody || !empty || !more) {
    return;
  }

  let cursor;
  let hasRows = false;

  async function load(reset) {
    if (reset) {
      tbody.replaceChildren();
      cursor = undefined;
      hasRows = false;
    }
    const params = new URLSearchParams();
    if (cursor) {
      params.set("cursor", cursor);
    }
    const response = await fetch(`/api/objects?${params.toString()}`);
    if (!response.ok) {
      setStatus(await readError(response), "error");
      return;
    }
    const body = await response.json();
    for (const object of body.objects) {
      hasRows = true;
      const tr = document.createElement("tr");
      const keyTd = document.createElement("td");
      keyTd.textContent = object.key;
      const sizeTd = document.createElement("td");
      sizeTd.textContent = formatBytes(object.size);
      const timeTd = document.createElement("td");
      timeTd.textContent = formatTime(object.uploaded);
      const actionTd = document.createElement("td");
      actionTd.className = "actions";
      const open = document.createElement("a");
      open.href = `/v/${object.key.split("/").map(encodeURIComponent).join("/")}`;
      open.textContent = "開く";
      const del = document.createElement("button");
      del.type = "button";
      del.className = "danger";
      del.textContent = "削除";
      del.addEventListener("click", async () => {
        if (!window.confirm(`${object.key} を削除しますか？`)) {
          return;
        }
        const deleted = await fetch(`/api/objects?key=${encodeURIComponent(object.key)}`, {
          method: "DELETE",
        });
        if (!deleted.ok) {
          setStatus(await readError(deleted), "error");
          return;
        }
        await load(true);
      });
      actionTd.append(open, del);
      tr.append(keyTd, sizeTd, timeTd, actionTd);
      tbody.append(tr);
    }
    cursor = body.cursor;
    more.hidden = !body.truncated;
    empty.hidden = hasRows;
    table.hidden = !hasRows;
  }

  more.addEventListener("click", () => {
    load(false).catch((error) => setStatus(String(error), "error"));
  });
  await load(true);
}

export async function bootUpload() {
  await loadWho();
  const form = document.querySelector("#form");
  const fileInput = document.querySelector("#file");
  const keyInput = document.querySelector("#key");
  if (!form || !fileInput || !keyInput) {
    return;
  }

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file && keyInput.value.trim().length === 0) {
      keyInput.value = file.name;
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = fileInput.files?.[0];
    if (!file) {
      setStatus("ファイルを選んでください", "error");
      return;
    }
    const data = new FormData();
    data.set("file", file);
    if (keyInput.value.trim().length > 0) {
      data.set("key", keyInput.value.trim());
    }
    setStatus("アップロード中…");
    const response = await fetch("/api/objects", { method: "POST", body: data });
    if (!response.ok) {
      setStatus(await readError(response), "error");
      return;
    }
    const body = await response.json();
    setStatus(`保存しました: ${body.key}`, "ok");
    form.reset();
  });
}
