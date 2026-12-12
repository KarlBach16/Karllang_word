// Native word hub payload. Word lists and search remain in the WebView.

function getNativeWordsPayload() {
  return {
    title: DOM.wordHubTitle?.textContent?.trim() || "Words",
    items: [
      {
        action: "mistakes",
        label: DOM.wordHubMistakesLabel?.textContent?.trim() || "Difficult words",
        icon: "warning",
      },
      {
        action: "bookmark",
        label: DOM.wordHubBookmarkLabel?.textContent?.trim() || "Bookmarks",
        icon: "bookmark",
      },
      {
        action: "search",
        label: DOM.wordHubSearchLabel?.textContent?.trim() || "Search",
        icon: "search",
      },
    ],
  };
}

function getNativeWordById(id) {
  return getAllWords().find((word) => String(word.id) === String(id)) || null;
}

function dispatchNativeWordAction(detail = {}) {
  if (detail.action === "search_query") {
    if (DOM.searchInput) DOM.searchInput.value = detail.value || "";
    handleSearch();
    scheduleNativeChromeUpdate({ force: true });
    return;
  }
  if (detail.action === "search_mode") {
    if (DOM.searchMode) DOM.searchMode.value = detail.value || "ui";
    handleSearch();
    scheduleNativeChromeUpdate({ force: true });
    return;
  }

  const word = getNativeWordById(detail.wordId);
  if (!word) return;

  if (detail.action === "word_speak") {
    speakStudyText(buildStudyForm(word));
    return;
  }

  if (detail.action === "word_bookmark") {
    toggleBookmark(String(word.id));
    renderWordbookIfNeeded();
    scheduleNativeChromeUpdate({ force: true });
    return;
  }

  if (detail.action === "word_detail") {
    openWordDetail(word);
    scheduleNativeChromeUpdate({ force: true });
  }
}

function initNativeWordsBridge() {
  const plugin = getNativeChromePlugin();
  if (!plugin || typeof plugin.addListener !== "function") return;
  plugin.addListener("wordAction", dispatchNativeWordAction);
  plugin.addListener("searchAction", dispatchNativeWordAction);
}
