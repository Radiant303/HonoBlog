import { AppError } from '../common/common';
import type { LinkKind } from '../common/site';
import { AuthRepository } from '../database/auth';
import type { AppDatabase } from '../database/connection';
import { ManagementRepository } from '../database/management';
import { SiteRepository } from '../database/site';
import { assertInteger, assertText } from '../utils/text';
import { booleanField, conflict, objectFields, pagination, positive } from '../utils/validation';
import { renderMarkdown } from './markdown';
import { SiteQueryService } from './site';
import { urlField, validateSettings } from './settings';

export class ManagementService {
  private readonly repo:ManagementRepository;
  private readonly site:SiteRepository;
  private readonly audit:AuthRepository;
  constructor(private readonly db:AppDatabase) {
    this.repo = new ManagementRepository(db);
    this.site = new SiteRepository(db);
    this.audit = new AuthRepository(db);
  }
  links(kind:LinkKind, query:Record<string,string|undefined>) {
    const {page,pageSize} = pagination(query);
    return this.repo.list(kind,page,pageSize);
  }
  saveLink(kind:LinkKind, id:number|null, input:unknown, actor:number) {
    const v = objectFields(input,['title','description','image','link','visible','sortOrder','version']);
    const row = {id:id === null?0:positive(id),title:assertText(v.title,'名称',100),description:assertText(v.description,'简介',500),
      link:urlField(v.link,'链接'),image:urlField(v.image,kind==='projects'?'封面':'头像',true),visible:booleanField(v.visible,'展示状态'),
      sortOrder:assertInteger(v.sortOrder,'排序',-1000000,1000000), version:id===null?0:positive(v.version)};
    return this.db.transaction(()=>{
      if (this.repo.duplicate(kind,row.link,row.id)) throw new AppError('DUPLICATE_LINK','该链接已经存在。',409);
      const now = new Date().toISOString(), saved = this.repo.save(kind,row,now) ?? conflict();
      this.audit.audit(actor,`${kind}.${id?'update':'create'}`,String(saved),now);
      return {id:saved, version:row.version+1};
    });
  }
  change(kind:LinkKind,id:number,input:unknown,actor:number,remove=false) {
    const v=objectFields(input,remove?['version']:['version','visible']);
    const visible=remove?null:booleanField(v.visible,'展示状态');
    return this.db.transaction(()=>{
      const now=new Date().toISOString(),version=positive(v.version);
      if (!this.repo.change(kind,positive(id),version,visible,now)) conflict();
      this.audit.audit(actor,`${kind}.${remove?'delete':visible?'show':'hide'}`,String(id),now);
      return {id,version:version+1};
    });
  }
  about() {
    const page = this.repo.about();
    return page ? {...page,comments:!!page.comments,description:page.description??''} : {version:0,title:'自述',description:'这是一份站长的自述报告，请查收。',contentMarkdown:'',contentHtml:'',comments:false};
  }
  async saveAbout(input:unknown, actor:number) {
    const v=objectFields(input,['title','description','comments','contentMarkdown','version']);
    const title=assertText(v.title,'标题',200),description=assertText(v.description,'描述',1000),comments=booleanField(v.comments,'允许评论');
    const contentMarkdown=assertText(v.contentMarkdown,'正文',200000).replace(/\r\n?/g,'\n');
    const rendered=await renderMarkdown(contentMarkdown);
    return this.db.transaction(()=>{
      if (v.version!==this.about().version) conflict();
      const now=new Date().toISOString();
      this.site.savePage({slug:'about',title,description,comments,contentMarkdown,contentHtml:rendered.html,contentText:rendered.text,updatedAt:now});
      this.audit.audit(actor,'pages.update','about',now);
      return this.about();
    });
  }
  settings() { return {settings:new SiteQueryService(this.site).getSettings(),version:this.repo.settingsVersion()}; }
  saveSettings(input:unknown,actor:number) {
    const v=objectFields(input,['version','settings']), settings=validateSettings(v.settings);
    return this.db.transaction(()=>{
      if (v.version!==this.repo.settingsVersion()) conflict();
      const now=new Date().toISOString();
      this.site.saveSettings(settings,now);
      this.audit.audit(actor,'settings.update','site',now);
      return this.settings();
    });
  }
}
