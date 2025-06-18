import { createVNode,render } from 'vue';
import ModalDialog from '../components/ModalDialog.vue';

export default function installModal() {

  // 创建挂载节点
  const modalContainer = document.createElement('div');
  modalContainer.id = 'jxt-modal-container';
  document.body.appendChild(modalContainer);
  
  // 创建Modal实例
  const modal = createVNode(ModalDialog);
  render(modal,modalContainer);
  if(window.jxt === undefined){
    window.jxt = {
        showModal: modal.component?.exposed?.showModal
    }
  }else{
    window.jxt.showModal = modal.component?.exposed?.showModal;
  }

}