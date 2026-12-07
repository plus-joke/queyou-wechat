module.exports={
 openCode(){const room=this.data.room||this.data.displayRoom;if(!room){wx.showToast({title:'开桌后可查看房间码',icon:'none'});return;}this.setData({codeExpanded:true,previewCode:room.code,previewName:room.name});},
 closeCode(){this.setData({codeExpanded:false});},
 stopEvent(){}
};
