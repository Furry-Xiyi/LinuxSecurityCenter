'use strict';

function startupCenter(outer, content, zoom=1, knowsOrigin=true, viewport=null) {
  const valid=rect=>rect&&['x','y','width','height'].every(key=>Number.isFinite(rect[key]))&&rect.width>0&&rect.height>0;
  if(!valid(outer)||!valid(content)||!Number.isFinite(zoom)||zoom<=0||!knowsOrigin) return {x:0,y:0};
  // Linux/Windows frame rectangles and the web contents are in DIPs;
  // convert only their center delta to the renderer's CSS coordinates.
  const viewportWidth=Number.isFinite(viewport?.width)&&viewport.width>0 ? viewport.width : content.width/zoom;
  const viewportHeight=Number.isFinite(viewport?.height)&&viewport.height>0 ? viewport.height : content.height/zoom;
  const x=(outer.x-content.x+outer.width/2)/zoom-viewportWidth/2;
  const y=(outer.y-content.y+outer.height/2)/zoom-viewportHeight/2;
  return Math.abs(x)<=128&&Math.abs(y)<=128 ? {x,y} : {x:0,y:0};
}

const startupHoldRemaining=(firstVisible,now)=>Math.max(0,160-Math.max(0,now-firstVisible));

module.exports={startupCenter,startupHoldRemaining};
