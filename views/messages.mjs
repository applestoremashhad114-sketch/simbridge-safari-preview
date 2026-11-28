import { avatarEl, clearNode, emptyStateEl, h, renderRichText, shortTime, simPickerEl, transcriptTime } from "../dom.mjs";
import { icon } from "../icons.mjs";
import { MessageText, PhoneNumber, safePhotoDataUrl, SearchText } from "../store.mjs";

export function renderMessages(container, {
  store,
  state,
  tr,
  onSetQuery,
  onOpenCompose,
  onSelectThread,
  onBackFromThread,
  onDial,
  onSendSms,
  onMarkThreadRead,
  onToggleMute,
  onToggleBlock,
  onDeleteConversation,
  onDeleteMessage,
  onCopy,
  onCopyCode,
  onOpenPhoneSheet,
  onOpenMenu,
}) {
  clearNode(container);

  if (state.selectedThread != null || state.selectedThreadAddress) {
    renderThreadView(container, {
      store, state, tr,
      onBack: onBackFromThread,
      onDial,
      onSendSms,
      onMarkThreadRead,
      onToggleMute,
      onToggleBlock,
      onDeleteConversation,
      onDeleteMessage,
      onCopy,
      onCopyCode,
      onOpenPhoneSheet,
      onOpenMenu,
    });
    return;
  }

  const header = h("div", { class: "page-header" },
    h("div", { class: "page-header-row" },
      h("h2", { class: "page-title" }, tr("messages")),
      h("button", {
        type: "button",
        class: "icon-btn accent",
        "aria-label": tr("newMessage"),
        onclick: onOpenCompose,
      }, icon("compose", 20)),
    ),
    h("div", { class: "search-box" },
      icon("search", 16),
      h("input", {
        type: "search",
        value: state.messagesQuery,
        placeholder: tr("searchMessages"),
        "aria-label": tr("searchMessages"),
        oninput: e => onSetQuery(e.target.value),
      }),
      state.messagesQuery
        ? h("button", {
            type: "button",
            class: "search-clear",
            "aria-label": tr("clear"),
            onclick: () => onSetQuery(""),
          }, icon("xmark", 14))
        : null,
    ),
  );

  const query = state.messagesQuery.trim();
  const allConvos = store.conversations();
  const filtered = query
    ? allConvos.filter(c => {
        const name = store.nameFor(c.address);
        if (SearchText.matches(query, name ? [name] : [], [c.address])) return true;
        return store.messages(c.thread).some(m => SearchText.matches(query, [MessageText.plain(m.body)], []));
      })
    : allConvos;

  const body = h("div", { class: "page-scroll" });
  if (!filtered.length) {
    if (query) {
      body.appendChild(emptyStateEl("search", tr("noResultsFor", query), tr("checkSpelling")));
    } else if (store.syncing) {
      body.appendChild(h("div", { class: "empty-state" },
        h("span", { class: "spinner lg" }),
        h("p", null, tr("syncing")),
      ));
    } else {
      body.appendChild(emptyStateEl("messages", tr("noMessages")));
    }
  } else {
    const list = h("div", { class: "mashhad-list" });
    for (const c of filtered) {
      const name = store.displayName(c.address, tr("unknown"));
      const photo = store.photoFor(c.address);
      const preview = MessageText.plain(c.last.body).replace(/\s+/g, " ").trim();
      const muted = store.isMuted(c.thread);
      const blocked = store.isBlocked(c.address);
      const sim = store.simName(c.last.sub, tr);

      list.appendChild(h("div", { class: "list-row convo-row" },
        h("button", {
          type: "button",
          class: "list-row-main",
          onclick: () => onSelectThread(c.thread, c.address),
        },
          h("span", { class: c.unread > 0 ? "unread-dot on" : "unread-dot" }),
          avatarEl(store.nameFor(c.address), photo, 42),
          h("span", { class: "row-body" },
            h("span", { class: "convo-top" },
              h("span", { class: "row-title" }, name),
              h("span", { class: "convo-meta" },
                muted ? icon("bellOff", 13, "meta-ico") : null,
                blocked ? icon("handRaised", 13, "meta-ico bad") : null,
                c.unread > 0 ? h("span", { class: "badge-pill", dir: "ltr" }, String(c.unread)) : null,
                h("span", { class: "row-time" }, shortTime(c.last.date, state.lang, tr)),
              ),
            ),
            h("span", { class: "convo-preview" },
              sim ? h("span", { class: "sim-mini" }, sim) : null,
              h("span", {
                class: "convo-snippet",
                dir: MessageText.isRightToLeft(preview) ? "rtl" : "ltr",
              }, preview || "\u00A0"),
            ),
          ),
        ),
        h("button", {
          type: "button",
          class: "icon-btn ghost row-action",
          "aria-label": tr("edit"),
          onclick: () => onOpenMenu({
            title: name,
            subtitle: store.formatted(c.address),
            items: [
              { label: tr("call"), icon: "phone", disabled: !state.linkReady, action: () => onDial(c.address, c.last.sub) },
              {
                label: tr(muted ? "showAlerts" : "hideAlerts"),
                icon: muted ? "bell" : "bellOff",
                disabled: !state.linkReady,
                action: () => onToggleMute(c.thread, !muted),
              },
              {
                label: tr(blocked ? "unblock" : "block"),
                icon: "handRaised",
                danger: !blocked,
                disabled: !state.linkReady,
                action: () => onToggleBlock(c.address, !blocked),
              },
              {
                label: tr("deleteConversation"),
                icon: "trash",
                danger: true,
                disabled: !state.linkReady,
                action: () => onDeleteConversation(c.thread),
              },
            ],
          }),
        }, icon("ellipsis", 18)),
      ));
    }
    body.appendChild(list);
  }

  container.appendChild(h("div", { class: "tab-page" }, header, body));
}

function renderThreadView(container, {
  store,
  state,
  tr,
  onBack,
  onDial,
  onSendSms,
  onMarkThreadRead,
  onToggleMute,
  onToggleBlock,
  onDeleteConversation,
  onDeleteMessage,
  onCopy,
  onCopyCode,
  onOpenPhoneSheet,
  onOpenMenu,
}) {
  const address = state.selectedThreadAddress || "";
  const threadId = state.selectedThread ?? store.threadFor(address);
  const msgs = threadId != null ? store.messages(threadId) : [];
  const lastMsg = msgs[msgs.length - 1];
  const resolvedAddress = address || lastMsg?.addr || "";
  const contactName = store.nameFor(resolvedAddress);
  const title = store.displayName(resolvedAddress, tr("unknown"));
  const photo = store.photoFor(resolvedAddress);
  const muted = threadId != null && store.isMuted(threadId);
  const blocked = store.isBlocked(resolvedAddress);

  if (threadId != null && msgs.some(m => m.box === 1 && !m.read && m.id > (store.readUpTo.get(threadId) ?? 0))) {
    onMarkThreadRead(threadId, msgs);
  }

  const header = h("div", { class: "subview-header thread-header" },
    h("button", { type: "button", class: "text-btn back-btn", onclick: onBack },
      icon(state.dir === "rtl" ? "chevronRight" : "chevronLeft", 18),
      h("span", null, tr("messages")),
    ),
    h("div", { class: "thread-peer" },
      avatarEl(contactName, photo, 30),
      h("div", { class: "thread-peer-text" },
        h("strong", null, title),
        contactName && resolvedAddress
          ? h("span", { dir: "ltr" }, store.formatted(resolvedAddress))
          : (muted ? h("span", null, tr("alertsHidden")) : null),
      ),
    ),
    h("div", { class: "thread-actions" },
      resolvedAddress
        ? h("button", {
            type: "button",
            class: "icon-btn ghost",
            "aria-label": tr("call"),
            disabled: !state.linkReady,
            onclick: () => onDial(resolvedAddress, store.preferredSim(resolvedAddress)),
          }, icon("phoneFill", 18))
        : null,
      h("button", {
        type: "button",
        class: "icon-btn ghost",
        "aria-label": tr("edit"),
        onclick: () => onOpenMenu({
          title,
          subtitle: store.formatted(resolvedAddress),
          items: [
            threadId != null ? {
              label: tr(muted ? "showAlerts" : "hideAlerts"),
              icon: muted ? "bell" : "bellOff",
              disabled: !state.linkReady,
              action: () => onToggleMute(threadId, !muted),
            } : null,
            resolvedAddress ? {
              label: tr(blocked ? "unblock" : "block"),
              icon: "handRaised",
              danger: !blocked,
              disabled: !state.linkReady,
              action: () => onToggleBlock(resolvedAddress, !blocked),
            } : null,
            threadId != null ? {
              label: tr("deleteConversation"),
              icon: "trash",
              danger: true,
              disabled: !state.linkReady,
              action: () => onDeleteConversation(threadId),
            } : null,
          ].filter(Boolean),
        }),
      }, icon("ellipsis", 18)),
    ),
  );

  const list = h("div", { class: "page-scroll thread-scroll", id: "thread-scroll" });
  if (!msgs.length) {
    list.appendChild(emptyStateEl("messages", tr("textMessageSms")));
  } else {
    let lastOutgoingIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].box !== 1) { lastOutgoingIdx = i; break; }
    }

    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      const prev = i > 0 ? msgs[i - 1] : null;
      const next = i + 1 < msgs.length ? msgs[i + 1] : null;
      const mine = m.box !== 1;
      const showTime = !prev || (m.date - prev.date > 3_600_000);
      const showSim = store.sims.length > 1 && m.sub != null && (!prev || prev.sub !== m.sub || showTime);
      const isTail = !next || (next.box !== 1) !== mine || (next.date - m.date > 3_600_000);

      if (showTime) {
        list.appendChild(h("div", { class: "thread-stamp" }, transcriptTime(m.date, state.lang, tr)));
      }
      if (showSim) {
        const simText = store.simName(m.sub, tr);
        if (simText) list.appendChild(h("div", { class: "thread-sim-tag" }, simText));
      }

      const parsed = MessageText.parse(m.body, true);
      const bubble = h("div", {
        class: `bubble ${mine ? "mine" : "theirs"} ${isTail ? "tail" : ""}`,
        onclick: () => onOpenMenu({
          title: shortTime(m.date, state.lang, tr),
          items: [
            parsed.code ? { label: tr("copyCode", parsed.code), icon: "copy", action: () => onCopyCode(parsed.code) } : null,
            { label: tr("copy"), icon: "copy", action: () => onCopy(parsed.text) },
            m.id > 0 ? {
              label: tr("deleteMessage"),
              icon: "trash",
              danger: true,
              disabled: !state.linkReady,
              action: () => onDeleteMessage(m.id),
            } : null,
          ].filter(Boolean),
        }),
      },
        renderRichText(parsed, {
          mine,
          onCode: code => onCopyCode(code),
          onPhone: num => onOpenPhoneSheet(num),
        }),
      );

      const row = h("div", { class: `bubble-row ${mine ? "mine" : "theirs"}` }, bubble);

      if (!mine && parsed.code) {
        row.appendChild(h("button", {
          type: "button",
          class: "otp-chip",
          onclick: () => onCopyCode(parsed.code),
        }, icon("copy", 13), h("span", null, tr("copyCode", parsed.code))));
      }

      if (mine && i === lastOutgoingIdx) {
        const statusText = m.box === 5 ? tr("notDelivered") : m.box === 4 ? tr("sending") : tr("sentAsSms");
        row.appendChild(h("span", { class: m.box === 5 ? "bubble-status bad" : "bubble-status" }, statusText));
      }

      list.appendChild(row);
    }
  }

  const draft = store.draft(resolvedAddress);
  const selectedSub = store.preferredSim(resolvedAddress);
  const input = h("textarea", {
    class: "composer-input",
    rows: 1,
    placeholder: tr("textMessageSms"),
    value: draft,
  });

  const sendBtn = h("button", {
    type: "button",
    class: "composer-send",
    "aria-label": tr("send"),
    disabled: !draft.trim() || !state.linkReady,
    onclick: () => {
      const body = input.value.trim();
      if (!body || !resolvedAddress) return;
      onSendSms(resolvedAddress, body, selectedSub);
    },
  }, icon("arrowUp", 18));

  const autoResize = () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(110, input.scrollHeight)}px`;
  };
  input.addEventListener("input", () => {
    store.setDraft(input.value, resolvedAddress);
    sendBtn.disabled = !input.value.trim() || !state.linkReady;
    autoResize();
  });
  input.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!sendBtn.disabled) sendBtn.click();
    }
  });
  queueMicrotask(autoResize);

  const simPicker = simPickerEl(store, selectedSub, sub => {
    store.setPreferredSim(sub, resolvedAddress);
  }, tr);

  const composer = h("div", { class: "composer-wrap" },
    !state.linkReady ? h("div", { class: "composer-offline-note" }, tr("willSendWhenConnected")) : null,
    h("div", { class: "composer-bar" },
      simPicker,
      input,
      sendBtn,
    ),
  );

  container.appendChild(h("div", { class: "tab-page thread-page" }, header, list, composer));
  queueMicrotask(() => {
    const sc = document.getElementById("thread-scroll");
    if (sc) sc.scrollTop = sc.scrollHeight;
  });
}

export function renderComposeModal(container, { store, state, tr, onClose, onSend }) {
  clearNode(container);

  const draft = state.composeDraft;
  const sendBtn = h("button", {
    type: "button",
    class: "text-btn strong",
    disabled: !(state.linkReady && PhoneNumber.digits(draft.to).length >= 2 && draft.body.trim()),
    onclick: () => onSend(draft.to.trim(), draft.body.trim(), draft.sub),
  }, tr("send"));

  const syncSendBtn = () => {
    sendBtn.disabled = !(state.linkReady && PhoneNumber.digits(draft.to).length >= 2 && draft.body.trim());
  };

  const header = h("div", { class: "sheet-header" },
    h("button", { type: "button", class: "text-btn", onclick: onClose }, tr("cancel")),
    h("h2", { class: "sheet-title" }, tr("newMessage")),
    sendBtn,
  );

  const suggestionsBox = h("div", { class: "compose-suggestions" });
  const renderSuggestions = () => {
    clearNode(suggestionsBox);
    const q = draft.to.trim();
    if (!q) return;
    const matches = store.contacts
      .filter(c => SearchText.matches(q, [c.name], (c.phones ?? []).map(p => p.n)))
      .slice(0, 6);
    for (const c of matches) {
      for (const p of c.phones ?? []) {
        suggestionsBox.appendChild(h("button", {
          type: "button",
          class: "list-row-btn",
          onclick: () => {
            draft.to = p.n;
            toInput.value = p.n;
            clearNode(suggestionsBox);
            syncSendBtn();
            bodyInput.focus();
          },
        },
          avatarEl(c.name, safePhotoDataUrl(c.photo), 34),
          h("span", { class: "row-body" },
            h("span", { class: "row-title" }, c.name),
            h("span", { class: "row-sub", dir: "ltr" }, store.formatted(p.n)),
          ),
        ));
      }
    }
  };

  const toInput = h("input", {
    type: "text",
    dir: "ltr",
    value: draft.to,
    placeholder: tr("searchNameOrNumber"),
    oninput: e => {
      draft.to = e.target.value;
      renderSuggestions();
      syncSendBtn();
    },
  });

  const bodyInput = h("textarea", {
    rows: 4,
    value: draft.body,
    placeholder: tr("textMessageSms"),
    oninput: e => {
      draft.body = e.target.value;
      syncSendBtn();
    },
  });

  const simPicker = simPickerEl(store, draft.sub ?? store.status?.defaultSub ?? store.sims[0]?.sub, sub => {
    draft.sub = sub;
  }, tr);

  const body = h("div", { class: "sheet-body" },
    h("div", { class: "mashhad-card" },
      h("label", { class: "field-label" }, tr("to")),
      toInput,
      suggestionsBox,
      simPicker ? h("div", { class: "compose-sim-row" }, simPicker) : null,
      h("label", { class: "field-label" }, tr("textMessageSms")),
      bodyInput,
    ),
  );

  container.appendChild(h("div", { class: "sheet-panel" }, header, body));
}
