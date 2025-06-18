import { createVNode, render } from "vue";
import ContentMenu from "../components/ContentMenu.vue";

export default function installContentMenu() {

  const contentMenuContainer = document.createElement("div");
  contentMenuContainer.id = "jxt-content-menu-container";
  document.body.appendChild(contentMenuContainer);

  const menu = createVNode(ContentMenu);
  render(menu, contentMenuContainer);
  if (window.jxt === undefined) {
    window.jxt = {
      showContentMenu: menu.component?.exposed?.showContentMenu,
    };
  }else{
    window.jxt.showContentMenu = menu.component?.exposed?.showContentMenu;
  }
}
