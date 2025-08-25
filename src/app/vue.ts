import '../assets/base.css';
import '../assets/vditor.css';

import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router/index.js';
import installModal from './plugins/modalPlugin.js';
import installContentMenu from './plugins/contentMenuPlugin.js';
import VueShortKey from 'vue3-shortkey';

const pinia = createPinia();
const app = createApp(App);


app.use(pinia);
app.use(router);
app.use(VueShortKey);

// 安装自定义插件
installModal();
installContentMenu();

app.mount('#app');
