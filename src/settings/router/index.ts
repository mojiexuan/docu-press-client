import { createRouter, createWebHashHistory } from 'vue-router';
import CommonView from '../views/CommonView.vue';
import EditorView from '../views/EditorView.vue';
import SidebarView from '../views/SidebarView.vue';
import ShortcutsView from '../views/ShortcutsView.vue';
import AboutView from '../views/AboutView.vue';

export default createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/common' },
    { path: '/common', component: CommonView },
    { path: '/editor', component: EditorView },
    { path: '/sidebar', component: SidebarView },
    { path: '/shortcuts', component: ShortcutsView },
    { path: '/about', component: AboutView },
  ],
});
