import { defineStore } from 'pinia';
import {RootType} from '../../types/global';

const useFileStore = defineStore('file',{
    state:()=>({
        currentRoot:{
            path:"",
            type:"directory"
        } as RootType,
        isEdit:false,
    }),
    getters:{
        getCurrentRoot:(state)=>{
            return state.currentRoot;
        },
        getIsEdit:(state)=>{
            return state.isEdit;
        }
    },
    actions:{
        setCurrentRoot(root:string,type:"file" | "directory"){
            const r = {
                path:root,
                type:type
            }
            this.currentRoot = r;
            localStorage.setItem('root',JSON.stringify(r));
        },
        setIsEdit(isEdit:boolean){
            this.isEdit = isEdit;
        }
    }
});

export default useFileStore;