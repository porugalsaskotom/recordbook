import { createScenarioManager } from "./application/scenario-manager.js";
import { COPY } from "./copy.js";
const OWNER_ID="OWNER_TELEGRAM_ID", PATH="/webhook", LEASE=300, MAX=Number.MAX_SAFE_INTEGER;
const res=(s,t)=>new Response(t,{status:s});
const esc=x=>String(x).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const nameOk=x=>typeof x==="string"&&x.trim().length>0&&x.trim().length<=100;
async function api(t,m,p){const r=await fetch(`https://api.telegram.org/bot${t}/${m}`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(p)});const b=await r.json();if(!r.ok||!b.ok){if(b.description?.includes("message is not modified"))return b;throw Error(b.description||"Telegram API error");}return b;}
const button=(text,callback_data)=>({text,callback_data});
async function updateMessage(t,s,key,text,rows=[]){
 const field=key+"_message_id",id=s[field];
 const payload={chat_id:s.chat_id,text,parse_mode:"HTML",reply_markup:{inline_keyboard:rows}};
 if(id){
  try{
   const edited=await api(t,"editMessageText",{...payload,message_id:id});
   return edited;
  }catch(error){
   const message=String(error);
   if(!message.includes("message can't be edited")&&!message.includes("message to edit not found"))throw error;
  }
 }
 const m=await api(t,"sendMessage",payload);
 if(id){try{await api(t,"deleteMessage",{chat_id:s.chat_id,message_id:id});}catch{}}
 s[field]=m.result.message_id;return m;
}
async function navigationButtons(db,s){
 const h=await db.prepare("SELECT * FROM navigation_history WHERE chat_id=? ORDER BY position DESC LIMIT 2").bind(s.chat_id).all();
 const snapshots=h.results||[],rows=[];
 const label=async x=>{
  if(x.screen==="projects")return "проекты";
  if(x.screen==="project"){const p=await db.prepare("SELECT name FROM projects WHERE id=?").bind(x.project_id).first();return p?.name||"проект";}
  if(x.screen==="category"){const c=await db.prepare("SELECT name FROM categories WHERE id=?").bind(x.category_id).first();return c?.name||"категория";}
  if(x.screen==="object"){const o=await db.prepare("SELECT name FROM objects WHERE id=?").bind(x.object_id).first();return o?.name||"объект";}
  if(x.screen==="object_values")return "характеристики объекта";
  if(x.screen==="object_value_choices"||x.screen==="characteristic"){const c=await db.prepare("SELECT name FROM characteristics WHERE id=?").bind(x.characteristic_id).first();return c?.name||"характеристика";}
  if(x.screen==="characteristics")return "характеристики";
  return "предыдущий экран";
 };
 if(snapshots[0]&&snapshots[0].screen!=="projects")rows.push([button("← "+await label(snapshots[0]),"back:1")]);
 if(snapshots[1]&&snapshots[1].screen!=="projects")rows.push([button("← "+await label(snapshots[1]),"back:2")]);
 if(s.screen!=="projects")rows.push([button("← к проектам","back:projects")]);
 return rows;
}
async function removeMessage(t,s,key){const field=key+"_message_id",id=s[field];if(!id)return;try{await api(t,"deleteMessage",{chat_id:s.chat_id,message_id:id});}catch{}s[field]=null;}
async function screen(t,s,text,rows=[]){return updateMessage(t,s,"main",text,rows);}
async function state(db,chat){return db.prepare("SELECT * FROM user_state WHERE chat_id=?").bind(String(chat)).first();}
async function save(db,s){await db.prepare(`INSERT INTO user_state(chat_id,main_message_id,actions_message_id,characteristics_message_id,current_project_id,current_category_id,current_object_id,screen,selected_characteristic_id,selected_value_id,pending_action,pending_target_type,pending_target_id,flow_name,flow_origin_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET main_message_id=excluded.main_message_id,actions_message_id=excluded.actions_message_id,characteristics_message_id=excluded.characteristics_message_id,current_project_id=excluded.current_project_id,current_category_id=excluded.current_category_id,current_object_id=excluded.current_object_id,screen=excluded.screen,selected_characteristic_id=excluded.selected_characteristic_id,selected_value_id=excluded.selected_value_id,pending_action=excluded.pending_action,pending_target_type=excluded.pending_target_type,pending_target_id=excluded.pending_target_id,flow_name=excluded.flow_name,flow_origin_json=excluded.flow_origin_json`).bind(s.chat_id,s.main_message_id??null,s.actions_message_id??null,s.characteristics_message_id??null,s.current_project_id??null,s.current_category_id??null,s.current_object_id??null,s.screen,s.selected_characteristic_id??null,s.selected_value_id??null,s.pending_action??null,s.pending_target_type??null,s.pending_target_id??null,s.flow_name??null,s.flow_origin_json??null).run();}
async function history(db,s){const x=await db.prepare("SELECT COALESCE(MAX(position),0)+1 n FROM navigation_history WHERE chat_id=?").bind(s.chat_id).first();await db.prepare("INSERT INTO navigation_history VALUES(?,?,?,?,?,?,?,?)").bind(s.chat_id,x.n,s.screen,s.current_project_id,s.current_category_id,s.current_object_id,s.selected_characteristic_id,s.selected_value_id).run();}
async function validSnapshot(db,x){
 if(x.screen==="projects")return true;
 if(!x.project_id||!await db.prepare("SELECT 1 FROM projects WHERE id=?").bind(x.project_id).first())return false;
 if(["project","category"].includes(x.screen))return x.screen==="project"?x.category_id==null:!!(x.category_id&&await db.prepare("SELECT 1 FROM categories WHERE id=? AND project_id=?").bind(x.category_id,x.project_id).first());
 if(["object","object_values","object_value_choices"].includes(x.screen)){
  if(!x.object_id||!await db.prepare("SELECT 1 FROM objects WHERE id=? AND project_id=?").bind(x.object_id,x.project_id).first())return false;
  if(x.screen==="object_value_choices")return !!(x.characteristic_id&&await db.prepare("SELECT 1 FROM characteristics WHERE id=? AND project_id=?").bind(x.characteristic_id,x.project_id).first());
  return true;
 }
 if(["characteristics","characteristic"].includes(x.screen))return x.screen==="characteristics"||!!(x.characteristic_id&&await db.prepare("SELECT 1 FROM characteristics WHERE id=? AND project_id=?").bind(x.characteristic_id,x.project_id).first());
 return false;
}
async function goBack(db,s){
 while(true){
  const x=await db.prepare("SELECT * FROM navigation_history WHERE chat_id=? ORDER BY position DESC LIMIT 1").bind(s.chat_id).first();
  if(!x){Object.assign(s,{screen:"projects",current_project_id:null,current_category_id:null,current_object_id:null,selected_characteristic_id:null,selected_value_id:null});return;}
  await db.prepare("DELETE FROM navigation_history WHERE chat_id=? AND position=?").bind(s.chat_id,x.position).run();
  if(!await validSnapshot(db,x))continue;
  Object.assign(s,{screen:x.screen,current_project_id:x.project_id,current_category_id:x.category_id,current_object_id:x.object_id,selected_characteristic_id:x.characteristic_id,selected_value_id:x.value_id});return;
 }
}
async function render(t,db,s){
 const rows=[],actions=[];
 let title="<b>проекты</b>",characteristicsRows=[],showCharacteristics=false;
 if(s.screen==="projects"){
  const r=await db.prepare("SELECT id,name,project_type FROM projects ORDER BY id").all();
  for(const p of r.results||[])rows.push([button((p.project_type==="collection"?"📦 ":"🗂 ")+p.name,"project:"+p.id)]);
  rows.push([button(COPY.add,"project_add")]);
 } else {
  const p=await db.prepare("SELECT * FROM projects WHERE id=?").bind(s.current_project_id).first();
  if(!p){s.screen="projects";s.current_project_id=s.current_category_id=s.current_object_id=null;return render(t,db,s);}
  if(["project","category"].includes(s.screen)){
   let c=null;if(s.current_category_id!==null)c=await db.prepare("SELECT * FROM categories WHERE id=? AND project_id=?").bind(s.current_category_id,p.id).first();
   if(s.current_category_id!==null&&!c){s.current_category_id=null;s.screen="project";c=null;}
   const cats=await db.prepare("SELECT c.id,c.name,(WITH RECURSIVE tree(id) AS (SELECT id FROM categories WHERE id=c.id UNION ALL SELECT x.id FROM categories x JOIN tree t ON x.parent_id=t.id) SELECT COALESCE(SUM(o.quantity),0) FROM tree LEFT JOIN objects o ON o.category_id=tree.id) total FROM categories c WHERE c.project_id=? AND c.parent_id IS ? ORDER BY "+(p.project_type==="collection"?"total DESC,c.name COLLATE NOCASE,c.id":"c.id")).bind(p.id,s.current_category_id).all();
   const objs=await db.prepare("SELECT id,name,quantity FROM objects WHERE project_id=? AND category_id IS ? ORDER BY "+(p.project_type==="collection"?"quantity DESC,name COLLATE NOCASE,id":"id")).bind(p.id,s.current_category_id).all();
   for(const x of cats.results||[])rows.push([button("📁 "+x.name+(p.project_type==="collection"&&x.total?" · "+x.total:""),"category:"+x.id)]);
   for(const x of objs.results||[])rows.push([button(x.name+(p.project_type==="collection"?" · "+x.quantity:""),"object:"+x.id)]);
   if(!c||c.category_type==="categories")rows.push([button(COPY.add,"category_add")]);
   else if(c.category_type==="objects")rows.push([button(COPY.add,"object_add")]);
   else if(c.category_type==="mixed")rows.push([button(COPY.add,"mixed_add")]);
   if(c){actions.push([button("✏️","category_rename"),button("🗑","category_delete")]);}
   else {
    actions.push([button("🗑","project_delete")]);
    showCharacteristics=p.project_type==="database";
    if(showCharacteristics){
     const cs=await db.prepare("SELECT c.id,c.name,c.selection_type,(SELECT group_concat(v.name, ' · ') FROM characteristic_values v WHERE v.characteristic_id=c.id ORDER BY v.id) values_text FROM characteristics c WHERE c.project_id=? ORDER BY c.id").bind(p.id).all();
     characteristicsRows=(cs.results||[]).map(x=>[button(x.name,"characteristic:"+x.id)]);
     
    }
   }
   let crumb="";if(c){const chain=await db.prepare("WITH RECURSIVE a(id,name,parent_id,depth) AS (SELECT id,name,parent_id,0 FROM categories WHERE id=? UNION ALL SELECT p.id,p.name,p.parent_id,a.depth+1 FROM categories p JOIN a ON a.parent_id=p.id) SELECT name FROM a WHERE depth>0 ORDER BY depth DESC").bind(c.id).all();crumb=(chain.results||[]).map(x=>x.name).join(" / ");}
   title=(crumb?esc(crumb)+"\n\n":"")+"<b>"+esc(c?.name||p.name)+"</b>";
  } else if(s.screen==="object"){
   const o=await db.prepare("SELECT * FROM objects WHERE id=? AND project_id=?").bind(s.current_object_id,p.id).first();
   if(!o){s.screen="category";s.current_object_id=null;return render(t,db,s);}
   title="<b>"+esc(o.name)+(p.project_type==="collection"?" · "+o.quantity:"")+"</b>";
   if(p.project_type==="collection")actions.push([button("+ количество","quantity_add")]);
   else actions.push([button("значения характеристик","object_values")]);
   actions.push([button("✏️","object_rename"),button("🗑","object_delete")]);
  } else if(s.screen==="object_values"){
   const cs=await db.prepare("SELECT c.id,c.name,(SELECT group_concat(v.name, ', ') FROM object_characteristic_values x JOIN characteristic_values v ON v.id=x.characteristic_value_id WHERE x.object_id=? AND x.characteristic_id=c.id) chosen FROM characteristics c WHERE c.project_id=? ORDER BY c.id").bind(s.current_object_id,p.id).all();
   title="<b>характеристики объекта</b>";for(const c of cs.results||[])rows.push([button(c.name+(c.chosen?" · "+c.chosen:""),"object_char:"+c.id)]);
  } else if(s.screen==="object_value_choices"){
   const c=await db.prepare("SELECT * FROM characteristics WHERE id=? AND project_id=?").bind(s.selected_characteristic_id,p.id).first();
   if(!c){s.screen="object_values";return render(t,db,s);}
   const vs=await db.prepare("SELECT v.id,v.name,EXISTS(SELECT 1 FROM object_characteristic_values x WHERE x.object_id=? AND x.characteristic_value_id=v.id) selected FROM characteristic_values v WHERE v.characteristic_id=? ORDER BY v.id").bind(s.current_object_id,c.id).all();
   title="<b>"+esc(c.name)+"</b>";for(const v of vs.results||[])rows.push([button((v.selected?"✓ ":"")+v.name,"assign_value:"+v.id)]);
  } else if(s.screen==="characteristics"){
   title="<b>характеристики</b>";const cs=await db.prepare("SELECT id,name FROM characteristics WHERE project_id=? ORDER BY id").bind(p.id).all();for(const x of cs.results||[])rows.push([button(x.name,"characteristic:"+x.id)]);rows.push([button(COPY.add,"characteristic_add")]);
  } else if(s.screen==="characteristic"){
   const c=await db.prepare("SELECT * FROM characteristics WHERE id=? AND project_id=?").bind(s.selected_characteristic_id,p.id).first();
   if(!c){s.screen="project";s.current_category_id=null;return render(t,db,s);}
   const vs=await db.prepare("SELECT * FROM characteristic_values WHERE characteristic_id=? ORDER BY id").bind(c.id).all();
   title="<b>"+esc(c.name)+"</b>";for(const v of vs.results||[])rows.push([button(v.name,"value:"+v.id)]);
   rows.push([button(COPY.add,"value_add")]);actions.push([button("🗑","characteristic_delete")]);
  }
 }
 if(s.screen!=="projects")actions.push(...await navigationButtons(db,s));
 await screen(t,s,title,rows);
 if(showCharacteristics)await updateMessage(t,s,"characteristics","<b>характеристики</b>",[...characteristicsRows,[button(COPY.add,"characteristic_add")]]);
 else await removeMessage(t,s,"characteristics");
 if(actions.length)await updateMessage(t,s,"actions","<b>действия</b>",actions);else await removeMessage(t,s,"actions");
 await save(db,s);
}
const scenarios=createScenarioManager({screen,render,save});
async function ask(t,db,s,action,targetType,targetId,text){return scenarios.start(t,db,s,{name:action,action,targetType,targetId,text,rows:[]});}
async function start(t,db,chat){let s=await state(db,chat);if(!s){const m=await api(t,"sendMessage",{chat_id:chat,text:"проекты"});s={chat_id:String(chat),main_message_id:m.result.message_id,actions_message_id:null,characteristics_message_id:null,screen:"projects",current_project_id:null,current_category_id:null,current_object_id:null,selected_characteristic_id:null,selected_value_id:null};}else Object.assign(s,{screen:"projects",current_project_id:null,current_category_id:null,current_object_id:null,selected_characteristic_id:null,selected_value_id:null,pending_action:null,pending_target_type:null,pending_target_id:null});await save(db,s);await render(t,db,s);}
async function textInput(t,db,m){
 const s=await state(db,m.chat.id);if(!s?.pending_action)return;
 const a=s.pending_action,v=m.text.trim(),id=s.pending_target_id;
 const target=s.pending_target_type==="category"?"categories":s.pending_target_type==="object"?"objects":null;
 if(target){
  const row=await db.prepare(`SELECT id FROM ${target} WHERE id=? AND project_id=?`).bind(id,s.current_project_id).first();
  if(!row){s.pending_action=s.pending_target_type=s.pending_target_id=null;await save(db,s);return render(t,db,s);}
 }
 if(a==="quantity_add"){const n=Number(v);if(!/^\d+$/.test(v)||!Number.isSafeInteger(n)||n<1)return ask(t,db,s,a,"object",id,COPY.invalidQuantity);await db.prepare("UPDATE objects SET quantity=quantity+? WHERE id=? AND project_id=? AND quantity<=?").bind(n,id,s.current_project_id,MAX-n).run();}
 else {if(!nameOk(v))return ask(t,db,s,a,s.pending_target_type,id,COPY.invalidName);
 if(a==="project_add"){await db.prepare("INSERT INTO projects(name,project_type) VALUES(?,?)").bind(v,s.pending_target_type).run();}
 if(a==="category_add"){
  if(s.current_category_id!==null){const parent=await db.prepare("SELECT category_type FROM categories WHERE id=? AND project_id=?").bind(s.current_category_id,s.current_project_id).first();if(!parent||parent.category_type!=="categories")throw Error("category does not accept child categories");}
  await db.prepare("INSERT INTO categories(project_id,parent_id,name,category_type) VALUES(?,?,?,?)").bind(s.current_project_id,s.current_category_id,v,s.pending_target_type).run();
 }
 if(a==="object_add"){
  const p=await db.prepare("SELECT project_type FROM projects WHERE id=?").bind(s.current_project_id).first();
  if(!p)throw Error("project no longer exists");
  if(s.current_category_id!==null){const parent=await db.prepare("SELECT category_type FROM categories WHERE id=? AND project_id=?").bind(s.current_category_id,s.current_project_id).first();if(!parent||parent.category_type!=="objects")throw Error("category does not accept objects");}
  await db.prepare("INSERT INTO objects(project_id,category_id,name,quantity) VALUES(?,?,?,?)").bind(s.current_project_id,s.current_category_id,v,p.project_type==="collection"?1:null).run();
 }
 if(a==="category_rename")await db.prepare("UPDATE categories SET name=? WHERE id=? AND project_id=?").bind(v,id,s.current_project_id).run();
 if(a==="object_rename")await db.prepare("UPDATE objects SET name=? WHERE id=? AND project_id=?").bind(v,id,s.current_project_id).run();
 if(a==="characteristic_add")await db.prepare("INSERT INTO characteristics(project_id,name,selection_type) VALUES(?,?,?)").bind(s.current_project_id,v,s.pending_target_type).run();
 if(a==="value_add")await db.prepare("INSERT INTO characteristic_values(project_id,characteristic_id,name) VALUES(?,?,?)").bind(s.current_project_id,s.selected_characteristic_id,v).run();
 }
 await scenarios.finish(t,db,s);try{await api(t,"deleteMessage",{chat_id:m.chat.id,message_id:m.message_id});}catch{}
}
async function click(t,db,q){try{await api(t,"answerCallbackQuery",{callback_query_id:q.id});}catch{}const s=await state(db,q.message.chat.id);if(!s||![s.main_message_id,s.actions_message_id,s.characteristics_message_id].includes(q.message.message_id))return;const [a,v]=String(q.data).split(":"),id=Number(v);
 if(a==="scenario"&&v==="cancel")return scenarios.cancel(t,db,s);if(a==="back"){s.pending_action=s.pending_target_type=s.pending_target_id=null;if(v==="projects"){await db.prepare("DELETE FROM navigation_history WHERE chat_id=?").bind(s.chat_id).run();Object.assign(s,{screen:"projects",current_project_id:null,current_category_id:null,current_object_id:null,selected_characteristic_id:null,selected_value_id:null});}else{const count=v==="2"?2:1;for(let i=0;i<count;i++)await goBack(db,s);}await save(db,s);return render(t,db,s);}if(a==="cancel"){s.pending_action=s.pending_target_type=s.pending_target_id=null;await save(db,s);return render(t,db,s);}
 if(a==="project"){const p=await db.prepare("SELECT id FROM projects WHERE id=?").bind(id).first();if(!p)return;await db.prepare("DELETE FROM navigation_history WHERE chat_id=?").bind(s.chat_id).run();s.current_project_id=id;s.current_category_id=s.current_object_id=null;s.selected_characteristic_id=s.selected_value_id=null;s.screen="project";}
 else if(a==="category"){const c=await db.prepare("SELECT id FROM categories WHERE id=? AND project_id=?").bind(id,s.current_project_id).first();if(!c)return;s.current_category_id=id;s.screen="category";await history(db,s);}
 else if(a==="object"){const o=await db.prepare("SELECT * FROM objects WHERE id=? AND project_id=?").bind(id,s.current_project_id).first();if(!o)return;s.current_object_id=id;s.current_category_id=o.category_id;s.screen="object";await history(db,s);}
 else if(a==="project_add"){await screen(t,s,"<b>действия</b>\\nвыбери тип проекта",[[button("коллекция","project_type:collection")],[button("база объектов","project_type:database")],[button("← отмена","cancel")]]);await save(db,s);return;}
 else if(a==="project_type"){if(!["collection","database"].includes(v))return render(t,db,s);return ask(t,db,s,"project_add",v,"new","введи название проекта");}
 else if(a==="category_rename")return ask(t,db,s,"category_rename","category",s.current_category_id,COPY.promptRename);
 else if(a==="project_delete"){
  s.pending_action="project_delete";s.pending_target_type="project";s.pending_target_id=s.current_project_id;await save(db,s);
  await screen(t,s,"<b>действия</b>\nудалить проект и всё его содержимое?",[[button("🗑","project_delete_yes")],[button("← отмена","cancel")]]);await save(db,s);return;
 }
 else if(a==="project_delete_yes"){
  if(s.pending_action!=="project_delete"||s.pending_target_type!=="project"||Number(s.pending_target_id)!==Number(s.current_project_id))return render(t,db,s);
  const id=s.current_project_id;
  await db.batch([
   db.prepare("DELETE FROM navigation_history WHERE chat_id=? AND project_id=?").bind(s.chat_id,id),
   db.prepare("DELETE FROM projects WHERE id=?").bind(id),
   db.prepare("UPDATE user_state SET current_project_id=NULL,current_category_id=NULL,current_object_id=NULL,selected_characteristic_id=NULL,selected_value_id=NULL,pending_action=NULL,pending_target_type=NULL,pending_target_id=NULL WHERE chat_id=?").bind(s.chat_id)
  ]);
  Object.assign(s,{screen:"projects",current_project_id:null,current_category_id:null,current_object_id:null,selected_characteristic_id:null,selected_value_id:null,pending_action:null,pending_target_type:null,pending_target_id:null});
 }
 else if(a==="category_delete"){s.pending_action="category_delete";s.pending_target_type="category";s.pending_target_id=s.current_category_id;await screen(t,s,"<b>действия</b>\n"+COPY.confirmDeleteCategory,[[button(COPY.confirmDelete,"category_delete_yes")],[button("← отмена","cancel")]]);await save(db,s);return;}
 else if(a==="category_delete_yes"){
  if(s.pending_action!=="category_delete"||s.pending_target_type!=="category"||!s.pending_target_id)return;
  const c=await db.prepare("SELECT parent_id FROM categories WHERE id=? AND project_id=?").bind(s.pending_target_id,s.current_project_id).first();if(!c)return;
  const id=s.pending_target_id;
  await db.batch([
   db.prepare("UPDATE user_state SET current_category_id=NULL,current_object_id=NULL,selected_characteristic_id=NULL,selected_value_id=NULL,pending_action=NULL,pending_target_type=NULL,pending_target_id=NULL WHERE chat_id=?").bind(s.chat_id),
   db.prepare("WITH RECURSIVE tree(id) AS (SELECT id FROM categories WHERE id=? AND project_id=? UNION ALL SELECT c.id FROM categories c JOIN tree t ON c.parent_id=t.id WHERE c.project_id=?) DELETE FROM objects WHERE category_id IN (SELECT id FROM tree)").bind(id,s.current_project_id,s.current_project_id),
   db.prepare("WITH RECURSIVE tree(id) AS (SELECT id FROM categories WHERE id=? AND project_id=? UNION ALL SELECT c.id FROM categories c JOIN tree t ON c.parent_id=t.id WHERE c.project_id=?) DELETE FROM categories WHERE id IN (SELECT id FROM tree)").bind(id,s.current_project_id,s.current_project_id)
  ]);
  s.current_category_id=c.parent_id;s.current_object_id=null;s.pending_action=s.pending_target_type=s.pending_target_id=null;s.screen=c.parent_id===null?"project":"category";
 }
 else if(a==="mixed_add"){await screen(t,s,"<b>действия</b>\\nчто добавить?",[[button("категория","mixed_category")],[button("объект","mixed_object")],[button("← отмена","cancel")]]);await save(db,s);return;}
 else if(a==="mixed_category"){await screen(t,s,"<b>действия</b>\\nчто будет внутри категории?",[[button("категории","category_type:categories")],[button("объекты","category_type:objects")],[button("← отмена","cancel")]]);s.pending_action="category_add";s.pending_target_type=null;s.pending_target_id=null;await save(db,s);return;}
 else if(a==="mixed_object")return ask(t,db,s,"object_add",null,null,COPY.promptAddObject);
 else if(a==="category_add"){await screen(t,s,"<b>действия</b>\\nчто будет внутри категории?",[[button("категории","category_type:categories")],[button("объекты","category_type:objects")],[button("← отмена","cancel")]]);await save(db,s);return;}
 else if(a==="category_type"){if(!["categories","objects"].includes(v))return render(t,db,s);return ask(t,db,s,"category_add",v,null,COPY.promptAddCategory);}
 else if(a==="object_add")return ask(t,db,s,"object_add",null,null,COPY.promptAddObject);
 else if(a==="quantity_add")return ask(t,db,s,"quantity_add","object",s.current_object_id,COPY.promptAddQuantity);
 else if(a==="object_rename")return ask(t,db,s,"object_rename","object",s.current_object_id,COPY.promptRename);
 else if(a==="object_delete"){s.pending_action="object_delete";s.pending_target_type="object";s.pending_target_id=s.current_object_id;await screen(t,s,"<b>действия</b>\\n"+COPY.confirmDeleteObject,[[button(COPY.confirmDelete,"object_delete_yes")],[button("← отмена","cancel")]]);await save(db,s);return;}
 else if(a==="object_delete_yes"){
  if(s.pending_action!=="object_delete"||s.pending_target_type!=="object"||!s.pending_target_id)return;
  const id=s.pending_target_id;
  await db.batch([
   db.prepare("UPDATE user_state SET current_object_id=NULL,pending_action=NULL,pending_target_type=NULL,pending_target_id=NULL WHERE chat_id=?").bind(s.chat_id),
   db.prepare("DELETE FROM objects WHERE id=? AND project_id=?").bind(id,s.current_project_id)
  ]);
  s.screen="category";s.current_object_id=null;s.pending_action=s.pending_target_type=s.pending_target_id=null;
 }
 else if(a==="object_values"){s.screen="object_values";await history(db,s);}
 else if(a==="object_char"){const c=await db.prepare("SELECT id FROM characteristics WHERE id=? AND project_id=?").bind(id,s.current_project_id).first();if(!c)return;s.selected_characteristic_id=id;s.screen="object_value_choices";await history(db,s);}
 else if(a==="assign_value"){
  const o=await db.prepare("SELECT id FROM objects WHERE id=? AND project_id=?").bind(s.current_object_id,s.current_project_id).first();
  const vr=await db.prepare("SELECT id FROM characteristic_values WHERE id=? AND characteristic_id=? AND project_id=?").bind(id,s.selected_characteristic_id,s.current_project_id).first();
  if(!o||!vr)return;
  const ex=await db.prepare("SELECT 1 ok FROM object_characteristic_values WHERE object_id=? AND characteristic_value_id=?").bind(s.current_object_id,id).first();
  if(ex)await db.prepare("DELETE FROM object_characteristic_values WHERE object_id=? AND characteristic_value_id=?").bind(s.current_object_id,id).run();
  else{
   const typ=await db.prepare("SELECT selection_type FROM characteristics WHERE id=? AND project_id=?").bind(s.selected_characteristic_id,s.current_project_id).first();
   if(!typ)return;
   const ins=db.prepare("INSERT INTO object_characteristic_values(object_id,characteristic_value_id,characteristic_id,project_id) VALUES(?,?,?,?)").bind(s.current_object_id,id,s.selected_characteristic_id,s.current_project_id);
   if(typ.selection_type==="single")await db.batch([db.prepare("DELETE FROM object_characteristic_values WHERE object_id=? AND characteristic_id=?").bind(s.current_object_id,s.selected_characteristic_id),ins]);
   else await ins.run();
  }
  return render(t,db,s);
 }
 else if(a==="characteristics"){s.screen="characteristics";await history(db,s);}
 else if(a==="characteristic_add"){await screen(t,s,"<b>действия</b>\\nвыбери тип характеристики",[[button("одно значение","characteristic_type:single")],[button("несколько значений","characteristic_type:multiple")],[button("← отмена","cancel")]]);await save(db,s);return;}
 else if(a==="characteristic_type"){if(!["single","multiple"].includes(v))return render(t,db,s);return ask(t,db,s,"characteristic_add",v,null,"введи название характеристики");}
 else if(a==="characteristic"){const c=await db.prepare("SELECT id FROM characteristics WHERE id=? AND project_id=?").bind(id,s.current_project_id).first();if(!c)return;s.selected_characteristic_id=id;s.screen="characteristic";await history(db,s);}
 else if(a==="value_add")return ask(t,db,s,"value_add",null,null,"введи название значения");
 else if(a==="characteristic_delete"){
  const id=s.selected_characteristic_id;
  await db.batch([
   db.prepare("UPDATE user_state SET selected_characteristic_id=NULL,selected_value_id=NULL,pending_action=NULL,pending_target_type=NULL,pending_target_id=NULL WHERE chat_id=?").bind(s.chat_id),
   db.prepare("DELETE FROM characteristics WHERE id=? AND project_id=?").bind(id,s.current_project_id)
  ]);
  s.screen="characteristics";s.selected_characteristic_id=null;
 }
 else if(a==="value")return;
 else return;
 await save(db,s);await render(t,db,s);
}
async function claim(db,id){await db.prepare("DELETE FROM telegram_updates WHERE state='processed' AND completed_at<unixepoch()-2592000").run();const x=await db.prepare("INSERT INTO telegram_updates(update_id,state,lease_until,completed_at) VALUES(?,'processing',unixepoch()+?,NULL) ON CONFLICT(update_id) DO UPDATE SET state='processing',lease_until=excluded.lease_until,completed_at=NULL WHERE state='processing' AND lease_until<=unixepoch() RETURNING update_id").bind(id,LEASE).first();if(x)return true;const y=await db.prepare("SELECT state FROM telegram_updates WHERE update_id=?").bind(id).first();return y?.state==="processed"?"done":false;}
export default {async fetch(req,env){const u=new URL(req.url);if(u.pathname!==PATH)return res(404,"not found");if(req.method!=="POST")return res(405,"method not allowed");if(!env.TELEGRAM_WEBHOOK_SECRET||req.headers.get("X-Telegram-Bot-Api-Secret-Token")!==env.TELEGRAM_WEBHOOK_SECRET)return res(403,"forbidden");let x;try{x=await req.json();}catch{return res(400,"invalid JSON");}if(!Number.isSafeInteger(x?.update_id))return res(400,"invalid update");const m=x.message,q=x.callback_query,ch=q?.message?.chat??m?.chat,actor=q?.from?.id??m?.from?.id;if(ch?.type!=="private"||String(actor)!==String(env[OWNER_ID]))return res(200,"ok");if(!env.DB||!env.TELEGRAM_BOT_TOKEN)return res(503,"not configured");try{const c=await claim(env.DB,x.update_id);if(c==="done")return res(200,"ok");if(!c)return res(503,"busy");if(q)await click(env.TELEGRAM_BOT_TOKEN,env.DB,q);else if(typeof m?.text==="string"){if(m.text.trim().startsWith("/start"))await start(env.TELEGRAM_BOT_TOKEN,env.DB,m.chat.id);else if(m.text.trim().startsWith("/diagnostics")){const w=await api(env.TELEGRAM_BOT_TOKEN,"getWebhookInfo",{});await api(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:m.chat.id,text:"<b>webhook</b>\n"+esc(w.result.url||"не установлен")+"\nожидают: "+Number(w.result.pending_update_count||0)+"\nпоследняя ошибка: "+esc(w.result.last_error_message||"нет"),parse_mode:"HTML"});}else await textInput(env.TELEGRAM_BOT_TOKEN,env.DB,m);}await env.DB.prepare("UPDATE telegram_updates SET state='processed',lease_until=0,completed_at=unixepoch() WHERE update_id=?").bind(x.update_id).run();return res(200,"ok");}catch(e){console.error("recordbook update failed",e?.stack||String(e));try{await env.DB.prepare("DELETE FROM telegram_updates WHERE update_id=? AND state='processing'").bind(x.update_id).run();}catch{}return res(503,"temporary failure");}}};
