import './assets/base.css';
import { connectPreferences } from './preferences';

const disconnect = connectPreferences(window);
if (import.meta.hot) import.meta.hot.dispose(disconnect);

// 在捕获阶段禁用 WebView 默认菜单，保留组件自己的右键事件。
window.addEventListener('contextmenu', event => event.preventDefault(), { capture: true });
