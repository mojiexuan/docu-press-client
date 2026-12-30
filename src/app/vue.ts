import '../webview';

import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router/index.js';
import installContentMenu from './plugins/contentMenuPlugin.js';

const pinia = createPinia();
const app = createApp(App);


app.use(pinia);
app.use(router);

// 安装自定义插件
installContentMenu();

app.mount('#app');
