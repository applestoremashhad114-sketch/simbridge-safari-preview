import { clearNode, emptyStateEl, formatDuration, h, shortTime } from "../dom.mjs";
import { icon } from "../icons.mjs";
import { SearchText } from "../store.mjs";

export function renderRecents(container, {
  store,
  state,
  tr,
  onSetFilter,
  onSetQuery,
  onDial,
  onMessage,
  onCopy,
  onToggleBlock,
  onDeleteEntry,
  onConfirmClearAll,
  onOpenMenu,
}) {
  clearNode(container);

  const hasCalls = store.recents.length > 0;
  const header = h("div", { class: "page-header" },
    h("div", { class: "page-header-row" },
      h("h2", { class: "page-title" }, tr("recents")),
      hasCalls
        ? h("button", {
            type: "button",
            class: "text-btn danger",
            disabled: !state.linkReady,
            onclick: onConfirmClearAll,
          }, tr("clear"))
        : null,
    ),
    h("div", { class: "segmented compact" },
      h("button", {
        type: "button",
        class: state.recentsFilter === "all" ? "seg-btn active" : "seg-btn",
        onclick: () => onSetFilter("all"),
      }, tr("all")),
      h("button", {
        type: "button",
        class: state.recentsFilter === "missed" ? "seg-btn active" : "seg-btn",
        onclick: () => onSetFilter("missed"),
      }, tr("missed")),
    ),
    h("div", { class: "search-box" },
      icon("search", 16),
      h("input", {
        type: "search",
        value: state.recentsQuery,
        placeholder: tr("searchNameOrNumber"),
        "aria-label": tr("searchNameOrNumber"),
        oninput: e => onSetQuery(e.target.value),
      }),
      state.recentsQuery
        ? h("button", {
            type: "button",
            class: "search-clear",
            "aria-label": tr("clear"),
            onclick: () => onSetQuery(""),
          }, icon("xmark", 14))
        : null,
    ),
  );

  const query = state.recentsQuery.trim();
  const rows = store.recents.filter(entry => {
    if (state.recentsFilter === "missed" && entry.type !== 3) return false;
    if (!query) return true;
    const resolved = store.nameFor(entry.num) || entry.name || "";
    return SearchText.matches(query, resolved ? [resolved] : [], [entry.num]);
  });

  const body = h("div", { class: "page-scroll" });
  if (!rows.length) {
    body.appendChild(
      query
        ? emptyStateEl("search", tr("noResultsFor", query), tr("checkSpelling"))
        : emptyStateEl("clock", tr("noRecents")),
    );
  } else {
    const list = h("div", { class: "mashhad-list" });
    for (const entry of rows) {
      const resolved = store.nameFor(entry.num) || entry.name;
      const title = resolved || store.displayName(entry.num, tr("unknown"));
      const subtitleParts = [];
      if (resolved && entry.num) subtitleParts.push(`\u2066${store.formatted(entry.num)}\u2069`);
      const sim = store.simName(entry.sub, tr);
      if (sim) subtitleParts.push(sim);
      if (entry.dur > 0) subtitleParts.push(formatDuration(entry.dur));
      const blocked = entry.num ? store.isBlocked(entry.num) : false;
      if (blocked) subtitleParts.push(tr("blocked"));

      const typeIcon = entry.type === 3 ? "phoneMissed" : entry.type === 1 ? "phoneIn" : "phoneOut";

      const row = h("div", { class: entry.type === 3 ? "list-row missed" : "list-row" },
        h("button", {
          type: "button",
          class: "list-row-main",
          onclick: () => onDial(entry.num, entry.sub),
        },
          h("span", { class: `call-dir-icon ${entry.type === 3 ? "missed" : ""}` }, icon(typeIcon, 17)),
          h("span", { class: "row-body" },
            h("span", { class: "row-title" }, title),
            subtitleParts.length
              ? h("span", { class: "row-sub" }, subtitleParts.join(" · "))
              : null,
          ),
          h("span", { class: "row-time" }, shortTime(entry.date, state.lang, tr)),
        ),
        h("button", {
          type: "button",
          class: "icon-btn ghost row-action",
          "aria-label": tr("call"),
          onclick: () => onOpenMenu({
            title,
            subtitle: entry.num ? store.formatted(entry.num) : "",
            items: [
              entry.num ? { label: tr("call"), icon: "phone", disabled: !state.linkReady, action: () => onDial(entry.num, entry.sub) } : null,
              entry.num ? { label: tr("message"), icon: "messages", action: () => onMessage(entry.num) } : null,
              entry.num ? { label: tr("copy"), icon: "copy", action: () => onCopy(store.formatted(entry.num)) } : null,
              entry.num ? {
                label: tr(blocked ? "unblockCaller" : "blockCaller"),
                icon: "handRaised",
                danger: !blocked,
                disabled: !state.linkReady,
                action: () => onToggleBlock(entry.num, !blocked),
              } : null,
              { label: tr("deleteFromRecents"), icon: "trash", danger: true, disabled: !state.linkReady, action: () => onDeleteEntry(entry.id) },
            ].filter(Boolean),
          }),
        }, icon("ellipsis", 18)),
      );
      list.appendChild(row);
    }
    body.appendChild(list);
  }

  container.appendChild(h("div", { class: "tab-page" }, header, body));
}
