declare module '*.css';

interface Window {
  pioneerDesktop?: import('../shared/contracts/desktop-bridge').PioneerDesktopBridge;
}

declare module '*.png' {
  const url: string;
  export default url;
}
declare module '*.svg' {
  const url: string;
  export default url;
}
