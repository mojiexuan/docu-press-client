import default_file from "../../assets/icons/default_file.svg";
import markdown from "../../assets/icons/file_type_markdown.svg";

const getIcon = (ext:string)=>{
    switch (ext) {
        case "md":
        case "markdown":
            return markdown;
        default:
            return default_file;
    }
}

export {
    getIcon
}
