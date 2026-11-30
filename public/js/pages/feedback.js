/* feedback.html — any signed-in user sends feedback to the administrators */
"use strict";
boot({run:async()=>{
  $("#ff").onsubmit=async e=>{
    e.preventDefault();$("#ferr").textContent="";
    try{await busy($("#fbtn"),()=>API.sendFeedback({category:$("#fc").value,rating:$("#fr").value,message:$("#fm").value}));toast(t("fb_sent"),4000);e.target.reset()}
    catch(err){$("#ferr").textContent=tErr(err)}
  };
}});
