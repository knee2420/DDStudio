// 출구 "./browser" : 화면의 반응·프레임·리렌더를 지켜본다
export { observeFrames, type FrameMonitorHandle, type FrameMonitorOptions, type FrameSnapshot } from './browser/frameMonitor';
export { observeBrowser, untilPainted, type BrowserOptions } from './browser/observeBrowser';
export { createRenderMeter, type ComponentRenderStat, type RenderMeter, type RenderMeterOptions } from './browser/renderMeter';
