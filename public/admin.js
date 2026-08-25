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
    el.textContent = body.email ? body.email : "ローカル · Access 未接続";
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
  return date.toLocaleString("ja-JP", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function viewHref(key) {
  return `/v/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function confirmDelete(key) {
  const dialog = document.querySelector("#confirm");
  const text = document.querySelector("#confirm-text");
  const ok = document.querySelector("#confirm-ok");
  const cancel = document.querySelector("#confirm-cancel");
  if (!(dialog instanceof HTMLDialogElement) || !text || !ok || !cancel) {
    return Promise.resolve(window.confirm(`${key} を削除しますか？`));
  }

  text.textContent = `${key} を書庫から外しますか？`;
  dialog.showModal();

  return new Promise((resolve) => {
    const finish = (value) => {
      ok.removeEventListener("click", onOk);
      cancel.removeEventListener("click", onCancel);
      dialog.removeEventListener("cancel", onCancel);
      dialog.close();
      resolve(value);
    };
    const onOk = () => finish(true);
    const onCancel = () => finish(false);
    ok.addEventListener("click", onOk);
    cancel.addEventListener("click", onCancel);
    dialog.addEventListener("cancel", onCancel);
  });
}

function renderFolio(object, onDeleted) {
  const card = document.createElement("article");
  card.className = "folio";

  const body = document.createElement("div");
  const title = document.createElement("h2");
  const parts = object.key.split("/");
  const name = parts.pop() ?? object.key;
  if (parts.length > 0) {
    const dir = document.createElement("span");
    dir.className = "dir";
    dir.textContent = `${parts.join("/")}/`;
    title.append(dir);
  }
  title.append(name);

  const meta = document.createElement("p");
  meta.className = "meta";
  meta.textContent = `${formatBytes(object.size)} · ${formatTime(object.uploaded)}`;
  body.append(title, meta);

  const actions = document.createElement("div");
  actions.className = "actions";
  const open = document.createElement("a");
  open.className = "folio-open";
  open.href = viewHref(object.key);
  open.textContent = "開く";
  const del = document.createElement("button");
  del.type = "button";
  del.className = "btn danger";
  del.textContent = "削除";
  del.addEventListener("click", async () => {
    if (!(await confirmDelete(object.key))) {
      return;
    }
    const deleted = await fetch(`/api/objects?key=${encodeURIComponent(object.key)}`, {
      method: "DELETE",
    });
    if (!deleted.ok) {
      setStatus(await readError(deleted), "error");
      return;
    }
    await onDeleted();
  });
  actions.append(open, del);
  card.append(body, actions);
  return card;
}

export async function bootList() {
  await loadWho();
  const list = document.querySelector("#list");
  const empty = document.querySelector("#empty");
  const more = document.querySelector("#more");
  if (!list || !empty || !more) {
    return;
  }

  let cursor;
  let hasRows = false;

  async function load(reset) {
    if (reset) {
      list.replaceChildren();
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
    const payload = await response.json();
    for (const object of payload.objects) {
      hasRows = true;
      list.append(renderFolio(object, () => load(true)));
    }
    cursor = payload.cursor;
    more.hidden = !payload.truncated;
    empty.hidden = hasRows;
    list.hidden = !hasRows;
  }

  more.addEventListener("click", () => {
    load(false).catch((error) => setStatus(String(error), "error"));
  });
  setStatus("読み込み中…");
  await load(true);
  if (statusEl()?.dataset.kind !== "error") {
    setStatus("");
  }
}

export async function bootUpload() {
  await loadWho();
  const form = document.querySelector("#form");
  const drop = document.querySelector("#drop");
  const fileInput = document.querySelector("#file");
  const keyInput = document.querySelector("#key");
  const fileName = document.querySelector("#file-name");
  const successLink = document.querySelector("#success-link");
  const viewLink = document.querySelector("#view-link");
  if (
    !(form instanceof HTMLFormElement) ||
    !(drop instanceof HTMLElement) ||
    !(fileInput instanceof HTMLInputElement) ||
    !(keyInput instanceof HTMLInputElement)
  ) {
    return;
  }

  const showFile = (file) => {
    if (fileName) {
      fileName.textContent = file ? file.name : "";
    }
    if (file && keyInput.value.trim().length === 0) {
      keyInput.value = file.name;
    }
  };

  fileInput.addEventListener("change", () => {
    showFile(fileInput.files?.[0] ?? null);
  });

  ["dragenter", "dragover"].forEach((eventName) => {
    drop.addEventListener(eventName, (event) => {
      event.preventDefault();
      drop.classList.add("is-over");
    });
  });
  ["dragleave", "drop"].forEach((eventName) => {
    drop.addEventListener(eventName, (event) => {
      event.preventDefault();
      drop.classList.remove("is-over");
    });
  });
  drop.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files[0];
    if (!file) {
      return;
    }
    const transfer = new DataTransfer();
    transfer.items.add(file);
    fileInput.files = transfer.files;
    showFile(file);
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
    if (successLink) {
      successLink.hidden = true;
    }
    setStatus("置いています…");
    const response = await fetch("/api/objects", { method: "POST", body: data });
    if (!response.ok) {
      setStatus(await readError(response), "error");
      return;
    }
    const body = await response.json();
    setStatus(`保存しました: ${body.key}`, "ok");
    if (viewLink && body.viewPath) {
      viewLink.href = body.viewPath;
      if (successLink) {
        successLink.hidden = false;
      }
    }
    form.reset();
    showFile(null);
  });
}
