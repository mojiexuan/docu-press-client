type ShowModalIpcType = {
  type: "open-window";
  data:{
    title: string;
    message: string;
    url?: string;
  }
}