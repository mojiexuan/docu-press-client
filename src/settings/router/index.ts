import { createRouter, createWebHashHistory } from 'vue-router';

import CommonView from '../views/CommonView.vue';
import AboutView from '../views/AboutView.vue';

const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'app',
      redirect: '/common',
      children:[
        {
          path: 'common',
          name: 'common',
          component: CommonView
        },
        {
          path: 'about',
          name: 'about',
          component: AboutView
        }
      ]
    },
  ],
})

export default router
