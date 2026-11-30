setInterval(() => {
  void chrome.runtime.sendMessage('rebuilt?')
}, 1000)
