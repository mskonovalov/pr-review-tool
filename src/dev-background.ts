import './background.ts'

const stampUrl = chrome.runtime.getURL('build-stamp')

const builtStamp = async (): Promise<string> => {
  const response = await fetch(stampUrl, { cache: 'no-store' })
  return response.text()
}

const reloadWhenRebuilt = async (): Promise<void> => {
  // The stamp is absent while a build is replacing dist; the next ping reads it again.
  const stamp = await builtStamp().catch(() => undefined)
  if (stamp !== undefined && stamp !== chrome.runtime.getManifest().version_name) chrome.runtime.reload()
}

const reloadPullRequestTabs = async (): Promise<void> => {
  const tabs = await chrome.tabs.query({ url: 'https://github.com/*/*/pull/*' })
  await Promise.all(tabs.map((tab) => chrome.tabs.reload(tab.id)))
}

chrome.runtime.onMessage.addListener((_message, _sender, sendResponse) => {
  sendResponse()
  void reloadWhenRebuilt()
})

chrome.runtime.onInstalled.addListener(() => {
  void reloadPullRequestTabs()
})
