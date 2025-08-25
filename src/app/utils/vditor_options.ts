export const toolbar:(string | IMenuItem)[] = [
  {
    name:"undo",
    icon:`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="35" height="35" viewBox="0 0 24 24" fill="none">
<path d="M5.80007 11.4L3 8.5L3 15.5L9.99999 15.5L7.30002 12.8C11 10.2 16.1001 11 18.8 14.7C19 15 19.2 15.2 19.3 15.5L21.1 14.6C18.8999 10.8 14.7 8.69999 10.4 9.39999C8.70005 9.70001 7.19992 10.3 5.80007 11.4Z"   fill="#586069" >
</path>
</svg>`,
    tipPosition:'s'
  },
  {
    name:"redo",
    icon:`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="35" height="35" viewBox="0 0 35 35" fill="none">
<path d="M7 22.6042L4.375 21.2917C7.43759 15.75 13.5625 12.6875 19.8334 13.7084C22.3124 14.1459 24.5001 15.0208 26.5415 16.6251L30.625 12.3959L30.625 22.6042L20.4166 22.6042L24.3541 18.6668C18.9585 14.7292 11.5208 16.0417 7.72923 21.4375C7.43759 21.875 7.14595 22.1667 7 22.6042Z"   fill="#586069" >
</path>
</svg>
`,
    tipPosition:'s'
  },
  "|",
  {
    name:"emoji",
    tipPosition:'s'
  },
  {
    name:"headings",
    tipPosition:'s'
  },
  {
    name:"bold",
    tipPosition:'s'
  },
  {
    name:"italic",
    tipPosition:'s'
  },
  {
    name:"strike",
    tipPosition:'s'
  },
  "|",
  {
    name:"line",
    tipPosition:'s'
  },
  {
    name:"quote",
    icon:`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="24" height="24" viewBox="0 0 24 24" fill="none">
<path d="M15.5585 12.4781L15.5585 12.8154C15.7825 12.7834 15.9951 12.7554 16.1962 12.7314C16.3918 12.7073 16.5886 12.695 16.7855 12.6944C17.1747 12.6791 17.5628 12.7449 17.9251 12.8877C18.2873 13.0307 18.616 13.2474 18.8898 13.5242C19.1579 13.8035 19.3673 14.1336 19.5058 14.4952C19.6441 14.8567 19.7088 15.2423 19.6957 15.6292C19.7411 16.5286 19.43 17.4097 18.83 18.0816C18.5276 18.3899 18.1634 18.6308 17.7613 18.7886C17.359 18.9462 16.9281 19.0171 16.4966 18.9965C15.971 19.0059 15.45 18.896 14.9728 18.6751C14.4957 18.4543 14.075 18.1282 13.742 17.7214C12.9881 16.8023 12.5984 15.6382 12.6471 14.4507C12.6533 12.6507 13.1841 10.8916 14.1748 9.38872C15.3641 7.62584 16.909 6.13092 18.7104 5L19.6473 6.3223C18.4495 7.1651 17.4042 8.206 16.5565 9.4002C15.925 10.304 15.5774 11.3756 15.5585 12.4781ZM6.59135 18.6773C6.1178 18.4562 5.70154 18.1291 5.37491 17.7214C4.63509 16.796 4.25487 15.6343 4.3043 14.4507C4.30153 12.6322 4.82821 10.8523 5.82043 9.32824C6.9936 7.58132 8.52713 6.10558 10.3178 5L11.256 6.3223C10.0582 7.1651 9.013 8.206 8.16523 9.4002C7.53368 10.304 7.1861 11.3756 7.16716 12.4781L7.16716 12.8154C7.40786 12.7834 7.62808 12.7554 7.82782 12.7314C8.01539 12.7078 8.20404 12.6955 8.393 12.6944C8.78478 12.6829 9.1747 12.7518 9.53876 12.8967C9.90282 13.0416 10.2333 13.2594 10.51 13.5369C10.7859 13.8096 11.003 14.136 11.1479 14.4958C11.293 14.8556 11.3626 15.2413 11.3527 15.6291C11.3749 16.0765 11.3074 16.5238 11.1547 16.9448C11.0019 17.3659 10.7668 17.7523 10.4629 18.0815C10.1548 18.3889 9.78608 18.629 9.38029 18.7865C8.9745 18.944 8.54022 19.0155 8.10533 18.9965C7.58281 19.0077 7.0649 18.8985 6.59135 18.6773Z" fill-rule="evenodd"  fill="#586069" >
</path>
</svg>`,
    tipPosition:'s'
  },
  {
    name:"list",
    tipPosition:'s'
  },
  {
    name:"ordered-list",
    tipPosition:'s'
  },
  {
    name:"check",
    tipPosition:'s'
  },
  {
    name:"outdent",
    tipPosition:'s'
  },
  {
    name:"indent",
    tipPosition:'s'
  },
  {
    name:"code",
    tipPosition:'s'
  },
  {
    name:"inline-code",
    tipPosition:'s'
  },
  {
    name:"insert-after",
    tipPosition:'s'
  },
  {
    name:"insert-before",
    tipPosition:'s'
  },
  {
    name:"upload",
    tipPosition:'s'
  },
  {
    name:"link",
    tipPosition:'s'
  },
  {
    name:"table",
    tipPosition:'s'
  },
  {
    name:"both",
    tipPosition:'s'
  },
  {
    name:"export",
    tipPosition:'s'
  },
];

export const emoji = {
  "+1": "👍",
  "-1": "👎",
  "100": "💯",
  "1234": "🔢",
  "1st_place_medal": "🥇",
  "2nd_place_medal": "🥈",
  "3rd_place_medal": "🥉",
  "8ball": "🎱",
  ":grinning:": "😀",
  ":smiley:": "😃",
  ":grin:": "😁",
  ":laughing:": "😆",
  ":sweat_smile:": "😅",
  ":joy:": "😂",
  ":rofl:": "🤣",
  ":heart_eyes:": "😍",
  ":kissing_heart:": "😘",
  ":kissing:": "😗",
  ":kissing_smiling_eyes:": "😙",
  ":kissing_closed_eyes:": "😚",
  ":stuck_out_tongue_winking_eye:": "😜",
  ":stuck_out_tongue_closed_eyes:": "😝",
  ":crazy_face:": "🤪",
  ":thinking:": "🤔",
  ":face_with_monocle:": "🤓",
  ":nerd_face:": "🤓",
  ":exploding_head:": "🤯",
  ":shushing_face:": "🤫",
  ":zipper_mouth_face:": "🤐",
  ":woozy_face:": "🥴",
  ":face_with_thermometer:": "🤒",
  ":face_with_head_bandage:": "🤕",
  ":face_vomiting:": "🤮",
  ":sneezing_face:": "🤧",
  ":mask:": "😷",
  ":cold_face:": "🥶",
  ":hot_face:": "🥵",
  ":flushed:": "😳",
  ":pleading_face:": "🥺",
  ":angry:": "😡",
  ":rage:": "😠",
  ":pouting_face:": "😡",
};
