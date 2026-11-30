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
