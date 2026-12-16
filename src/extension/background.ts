import { $init, diff, type FileChange } from '../../sem-diff/out/sem_diff.js'
import { gatewayPort, signedInPort, signInPort, type GatewayRequest } from './gateway.ts'
import { answerGatewayRequest, hasValidToken, signInWithSavedUrl } from './signin.ts'
import { removeOldJevAnswers } from './storage.ts'

chrome.runtime.onStartup.addListener(() => {
  void removeOldJevAnswers()
})

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === gatewayPort) {
    port.onMessage.addListener((request: GatewayRequest) => {
      void answerGatewayRequest(request).then((answer) => {
        port.postMessage(answer)
      })
    })
    return
  }
  if (port.name === signedInPort) {
    void hasValidToken().then((signedIn) => {
      port.postMessage(signedIn)
    })
    return
  }
  if (port.name === signInPort) {
    void signInWithSavedUrl().then((answer) => {
      port.postMessage(answer)
    })
    return
  }
  port.onMessage.addListener((files: FileChange[]) => {
    void $init.then(() => {
      port.postMessage(diff(files))
    })
  })
})
