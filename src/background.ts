import { $init, diff, type FileChange } from '../sem-diff/out/sem_diff.js'

chrome.runtime.onConnect.addListener((port) => {
  port.onMessage.addListener((files: FileChange[]) => {
    void $init.then(() => {
      port.postMessage(diff(files))
    })
  })
})
