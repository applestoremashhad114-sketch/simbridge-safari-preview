import { avatarEl, clearNode, emptyStateEl, h } from "../dom.mjs";
import { icon } from "../icons.mjs";
import { safePhotoDataUrl, SearchText } from "../store.mjs";

const PHONE_KINDS = ["mobile", "home", "work", "main", "other"];

function kindLabel(phone, tr) {
  if (phone.label?.trim()) return phone.label.trim();
  const k = PHONE_KINDS.includes(phone.type) ? phone.type : "other";
  return tr(k);
}

export function renderContacts(container, {
  store,
  state,
  tr,
  onSetQuery,
  onSelectContact,
  onOpenNewContact,
  onEditContact,
  onDial,
  onMessage,
  onToggleStar,
  onToggleBlock,
  onCopy,
  onBackFromDetail,
}) {
  clearNode(container);

  const selected = state.selectedContactId != null
    ? store.contacts.find(c => c.id === state.selectedContactId) ?? null
    : null;

  if (selected) {
    renderContactDetail(container, {
      store, state, contact: selected, tr,
      onBack: onBackFromDetail,
      onEdit: () => onEditContact(selected),
      onDial,
      onMessage,
      onToggleStar,
      onToggleBlock,
      onCopy,
    });
    return;
  }

  const header = h("div", { class: "page-header" },
    h("div", { class: "page-header-row" },
      h("h2", { class: "page-title" }, tr("contacts")),
      h("button", {
        type: "button",
        class: "icon-btn accent",
        "aria-label": tr("newContact"),
        disabled: !state.linkReady,
        onclick: () => onOpenNewContact(""),
      }, icon("plus", 20)),
    ),
    h("div", { class: "search-box" },
      icon("search", 16),
      h("input", {
        type: "search",
        value: state.contactsQuery,
        placeholder: tr("searchContacts"),
        "aria-label": tr("searchContacts"),
        oninput: e => onSetQuery(e.target.value),
      }),
      state.contactsQuery
        ? h("button", {
            type: "button",
            class: "search-clear",
            "aria-label": tr("clear"),
            onclick: () => onSetQuery(""),
          }, icon("xmark", 14))
        : null,
    ),
  );

  const query = state.contactsQuery.trim();
  const filtered = query
    ? store.contacts.filter(c => SearchText.matches(
        query,
        [c.name, ...(c.emails ?? [])],
        (c.phones ?? []).map(p => p.n),
      ))
    : store.contacts;

  const body = h("div", { class: "page-scroll" });
  const favs = !query ? store.favourites() : [];

  if (!filtered.length) {
    body.appendChild(
      query
        ? emptyStateEl("search", tr("noResultsFor", query), tr("checkSpelling"))
        : emptyStateEl("contacts", tr("noContacts")),
    );
  } else {
    if (favs.length) {
      body.appendChild(h("div", { class: "section-header" }, tr("favourites")));
      const favList = h("div", { class: "mashhad-list" });
      for (const c of favs) {
        const primary = c.phones?.[0];
        favList.appendChild(h("div", { class: "list-row" },
          h("button", {
            type: "button",
            class: "list-row-main",
            onclick: () => primary ? onDial(primary.n) : onSelectContact(c.id),
          },
            avatarEl(c.name, safePhotoDataUrl(c.photo), 38),
            h("span", { class: "row-body" },
              h("span", { class: "row-title" }, c.name),
              primary
                ? h("span", { class: "row-sub" }, `${kindLabel(primary, tr)} · \u2066${store.formatted(primary.n)}\u2069`)
                : null,
            ),
          ),
          h("button", {
            type: "button",
            class: "icon-btn ghost row-action",
            "aria-label": c.name,
            onclick: () => onSelectContact(c.id),
          }, icon("info", 18)),
        ));
      }
      body.appendChild(favList);
      body.appendChild(h("div", { class: "section-header" }, tr("allContacts")));
    }

    const list = h("div", { class: "mashhad-list" });
    for (const c of filtered) {
      const primary = c.phones?.[0];
      list.appendChild(h("button", {
        type: "button",
        class: "list-row-btn",
        onclick: () => onSelectContact(c.id),
      },
        avatarEl(c.name, safePhotoDataUrl(c.photo), 38),
        h("span", { class: "row-body" },
          h("span", { class: "row-title" }, c.name),
          primary ? h("span", { class: "row-sub", dir: "ltr" }, store.formatted(primary.n)) : null,
        ),
        c.starred ? h("span", { class: "star-badge" }, icon("starFill", 14)) : null,
        icon(state.dir === "rtl" ? "chevronLeft" : "chevronRight", 16, "chevron-muted"),
      ));
    }
    body.appendChild(list);
  }

  container.appendChild(h("div", { class: "tab-page" }, header, body));
}

function renderContactDetail(container, {
  store,
  state,
  contact,
  tr,
  onBack,
  onEdit,
  onDial,
  onMessage,
  onToggleStar,
  onToggleBlock,
  onCopy,
}) {
  const header = h("div", { class: "subview-header" },
    h("button", { type: "button", class: "text-btn back-btn", onclick: onBack },
      icon(state.dir === "rtl" ? "chevronRight" : "chevronLeft", 18),
      h("span", null, tr("contacts")),
    ),
    h("button", {
      type: "button",
      class: "text-btn",
      disabled: !state.linkReady,
      onclick: onEdit,
    }, tr("edit")),
  );

  const primary = contact.phones?.[0];
  const anyBlocked = (contact.phones ?? []).some(p => store.isBlocked(p.n));

  const hero = h("div", { class: "contact-hero" },
    avatarEl(contact.name, safePhotoDataUrl(contact.photo), 78),
    h("h2", null, contact.name),
    primary
      ? h("div", { class: "contact-quick-actions" },
          h("button", {
            type: "button",
            class: "quick-action-btn",
            onclick: () => onMessage(primary.n),
          }, icon("messages", 20), h("span", null, tr("message"))),
          h("button", {
            type: "button",
            class: "quick-action-btn primary",
            disabled: !state.linkReady,
            onclick: () => onDial(primary.n),
          }, icon("phoneFill", 20), h("span", null, tr("call"))),
        )
      : null,
  );

  const body = h("div", { class: "page-scroll padded" }, hero);

  if (contact.phones?.length) {
    body.appendChild(h("div", { class: "mashhad-card grouped" },
      ...contact.phones.map(p => h("div", { class: "detail-item" },
        h("button", {
          type: "button",
          class: "detail-item-main",
          onclick: () => onDial(p.n),
        },
          h("span", { class: "detail-kicker" }, kindLabel(p, tr)),
          h("span", { class: "detail-val", dir: "ltr" }, store.formatted(p.n)),
        ),
        h("div", { class: "detail-item-actions" },
          h("button", {
            type: "button",
            class: "icon-btn ghost",
            "aria-label": tr("copy"),
            onclick: () => onCopy(store.formatted(p.n)),
          }, icon("copy", 16)),
          h("button", {
            type: "button",
            class: "icon-btn ghost",
            "aria-label": tr("message"),
            onclick: () => onMessage(p.n),
          }, icon("messages", 17)),
        ),
      )),
    ));
  }

  if (contact.emails?.length) {
    body.appendChild(h("div", { class: "mashhad-card grouped" },
      ...contact.emails.map(em => h("a", {
        href: `mailto:${em}`,
        class: "detail-item link-item",
      },
        h("div", { class: "detail-item-main" },
          h("span", { class: "detail-kicker" }, tr("email")),
          h("span", { class: "detail-val", dir: "ltr" }, em),
        ),
      )),
    ));
  }

  body.appendChild(h("div", { class: "mashhad-card grouped" },
    h("button", {
      type: "button",
      class: "list-action-row",
      disabled: !state.linkReady,
      onclick: () => onToggleStar(contact.id, !contact.starred),
    },
      icon(contact.starred ? "starFill" : "star", 17),
      h("span", null, tr(contact.starred ? "removeFromFavourites" : "addToFavourites")),
    ),
    primary
      ? h("button", {
          type: "button",
          class: anyBlocked ? "list-action-row" : "list-action-row danger",
          disabled: !state.linkReady,
          onclick: () => onToggleBlock(primary.n, !anyBlocked),
        },
          icon("handRaised", 17),
          h("span", null, tr(anyBlocked ? "unblockCaller" : "blockCaller")),
        )
      : null,
  ));

  container.appendChild(h("div", { class: "tab-page" }, header, body));
}

export function renderContactEditor(container, { draft, isEdit, linkReady, tr, onClose, onSave, onRedraw }) {
  clearNode(container);

  const cleanName = () => draft.name.trim();
  const hasPhone = () => draft.phones.some(p => p.n.trim());
  const canSave = linkReady && Boolean(cleanName() && hasPhone());

  const saveBtn = h("button", {
    type: "button",
    class: "text-btn strong",
    disabled: !canSave,
    onclick: () => onSave({
      id: draft.id ?? null,
      name: cleanName(),
      phones: draft.phones
        .map(p => ({
          n: p.n.trim(),
          type: p.type,
          ...(p.customLabel && (p.type === "other" || p.label)
            ? { label: p.label.trim() }
            : isEdit && p.hadCustomLabel && !p.customLabel
              ? { label: "" }
              : {}),
        }))
        .filter(p => p.n),
      emails: draft.emails.map(e => e.trim()).filter(Boolean),
    }),
  }, tr("save"));

  const updateSaveState = () => {
    saveBtn.disabled = !(linkReady && Boolean(cleanName() && hasPhone()));
  };

  const header = h("div", { class: "sheet-header" },
    h("button", { type: "button", class: "text-btn", onclick: onClose }, tr("cancel")),
    h("h2", { class: "sheet-title" }, tr(isEdit ? "editContact" : "newContact")),
    saveBtn,
  );

  const nameCard = h("section", { class: "mashhad-card" },
    h("label", { class: "field-label" }, tr("name")),
    h("input", {
      type: "text",
      value: draft.name,
      placeholder: tr("name"),
      oninput: e => { draft.name = e.target.value; updateSaveState(); },
    }),
  );

  const phonesCard = h("section", { class: "mashhad-card grouped" },
    h("div", { class: "card-kicker" }, tr("phone")),
    ...draft.phones.map((p, idx) => h("div", { class: "editor-row" },
      h("div", { class: "editor-fields" },
        h("input", {
          type: "tel",
          dir: "ltr",
          value: p.n,
          placeholder: tr("phone"),
          oninput: e => { p.n = e.target.value; updateSaveState(); },
        }),
        h("div", { class: "editor-meta" },
          h("select", {
            "aria-label": tr("type"),
            onchange: e => {
              p.type = e.target.value;
              if (p.type !== "other") {
                p.customLabel = false;
                p.label = "";
              }
              onRedraw();
            },
          }, ...PHONE_KINDS.map(k => h("option", { value: k, selected: p.type === k }, tr(k)))),
          p.type === "other" || p.customLabel
            ? h("input", {
                type: "text",
                value: p.label || "",
                placeholder: tr("type"),
                oninput: e => {
                  p.label = e.target.value;
                  p.customLabel = Boolean(e.target.value.trim());
                },
              })
            : null,
        ),
      ),
      draft.phones.length > 1
        ? h("button", {
            type: "button",
            class: "icon-btn danger ghost",
            "aria-label": tr("remove"),
            onclick: () => { draft.phones.splice(idx, 1); onRedraw(); },
          }, icon("trash", 16))
        : null,
    )),
    h("button", {
      type: "button",
      class: "list-action-row accent",
      onclick: () => { draft.phones.push({ n: "", type: "mobile", label: "", customLabel: false }); onRedraw(); },
    }, icon("plus", 16), h("span", null, tr("addPhone"))),
  );

  const emailsCard = h("section", { class: "mashhad-card grouped" },
    h("div", { class: "card-kicker" }, tr("email")),
    ...draft.emails.map((em, idx) => h("div", { class: "editor-row" },
      h("input", {
        type: "email",
        dir: "ltr",
        value: em,
        placeholder: tr("email"),
        oninput: e => { draft.emails[idx] = e.target.value; },
      }),
      h("button", {
        type: "button",
        class: "icon-btn danger ghost",
        "aria-label": tr("remove"),
        onclick: () => { draft.emails.splice(idx, 1); onRedraw(); },
      }, icon("trash", 16)),
    )),
    h("button", {
      type: "button",
      class: "list-action-row accent",
      onclick: () => { draft.emails.push(""); onRedraw(); },
    }, icon("plus", 16), h("span", null, tr("addEmail"))),
  );

  const body = h("div", { class: "sheet-body" },
    nameCard,
    phonesCard,
    emailsCard,
    h("p", { class: "section-footer" }, tr(isEdit ? "contactEditedHost" : "contactSavedHost")),
  );

  container.appendChild(h("div", { class: "sheet-panel" }, header, body));
}
