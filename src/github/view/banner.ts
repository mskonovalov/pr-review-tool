const bannerClass = 'prr-banner'

export const showBanner = (message: string) => {
  const existing = document.querySelector(`.${bannerClass}`)
  if (existing?.textContent === message) return
  existing?.remove()
  const banner = document.createElement('div')
  banner.className = bannerClass
  banner.setAttribute('role', 'status')
  banner.textContent = message
  document.body.append(banner)
}

export const removeBanner = () => {
  document.querySelector(`.${bannerClass}`)?.remove()
}

const signInClass = 'prr-sign-in'

const promptButton = (className: string, text: string, onClick: () => void) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  button.textContent = text
  button.addEventListener('click', onClick)
  return button
}

export const showSignInPrompt = (message: string, onSignIn: () => void, onDismiss: () => void) => {
  const existing = document.querySelector(`.${signInClass} span`)
  if (existing !== null) {
    if (existing.textContent !== message) existing.textContent = message
    return
  }
  const prompt = document.createElement('div')
  prompt.className = signInClass
  prompt.setAttribute('role', 'status')
  const text = document.createElement('span')
  text.textContent = message
  const close = promptButton('prr-sign-in-close', '×', onDismiss)
  close.setAttribute('aria-label', 'Dismiss')
  prompt.append(text, promptButton('prr-sign-in-action', 'Sign in', onSignIn), close)
  document.body.append(prompt)
}

export const removeSignInPrompt = () => {
  document.querySelector(`.${signInClass}`)?.remove()
}
