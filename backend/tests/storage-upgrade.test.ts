import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { AppDatabase } from '../src/database/connection';
import { migrateDatabase } from '../src/database/migrations';
import { PostRepository } from '../src/database/posts';
import { PostWriteService } from '../src/services/posts/write';
import { operationsFixture } from './operations-fixture';
import { inputFromPost, postInput } from './helpers';

test('V13 升级保留标签、分类、文章状态、评论树、点赞和全文索引', async () => {
  const raw = new Database(':memory:', {strict:true});
  const db = new AppDatabase(':memory:',raw);
  try {
    raw.exec("PRAGMA foreign_keys=ON");
    migrateDatabase(raw,13);
    const repo = new PostRepository(db), write = new PostWriteService(db,repo);
    const original = await write.createPublished(postInput({tags:[{name:'标签'}],categories:[{name:'教程'}],
      contentMarkdown:'中文搜索ABC'}),'192.0.2.1');
    const deleted = await write.createDraft(postInput({slug:'deleted'}));
    write.softDeletePost(deleted.id,deleted.version);
    raw.exec(`INSERT INTO pages(slug,title,content_markdown,content_html,content_text,created_at,updated_at)
      VALUES('about','关于','','','','now','now');
      INSERT INTO comments(page_id,parent_id,content,status,created_at,submit_ip) VALUES
      ('post:1',NULL,'根','approved','now','192.0.2.2'),('post:1',1,'回复','approved','now',NULL),
      ('friends',NULL,'朋友','approved','now',NULL),('page:1',NULL,'关于','approved','now',NULL);
      INSERT INTO comment_likes VALUES(2,'guest:test','now');`);
    expect(db.runMigrations().applied).toEqual([14,15,16,17,18]);
    expect(db.runMigrations().applied).toEqual([]);
    expect(db.check().ok).toBe(true);
    expect(repo.getById(1)).toEqual(original);
    expect(repo.getById(deleted.id)!.deletedAt).not.toBeNull();
    expect(db.query("SELECT last_edit_ip FROM posts WHERE id=1").get()).toEqual({last_edit_ip:'192.0.2.1'});
    expect(db.query("SELECT id FROM comment_pages").all()).toHaveLength(4);
    expect(db.query("SELECT id FROM comments").all()).toHaveLength(4);
    expect(db.query("SELECT parent_id FROM comments JOIN comment_likes ON id=comment_id").get()).toEqual({parent_id:1});
    expect(db.query("SELECT submit_ip FROM comments WHERE id=1").get()).toEqual({submit_ip:'192.0.2.2'});
    expect(()=>db.query("UPDATE comments SET page_id='missing' WHERE id=3").run()).toThrow();
    expect(()=>db.query("UPDATE comments SET parent_id=1 WHERE id=3").run()).toThrow();
    expect(db.query("SELECT rowid FROM posts_fts WHERE posts_fts MATCH '文搜索'").get()).toEqual({ rowid:1 });
    db.query("INSERT INTO posts_fts(posts_fts,rank) VALUES('integrity-check',1)").run();
  } finally { db.close(); }
});

test('FTS 检索保留中文短词、引号、标点和字段范围。替换和撤回即时生效',async()=>{
  const f = await operationsFixture();
  try {
    const first = await f.write.createPublished(postInput({slug:'index',title:'SQLite 中文全文检索',
      summary:'摘要检索',contentMarkdown:'示例 "Foo" OR %_ 值'}));
    const search = (query:string, scope:'all'|'title'|'content'|'summary'='all') =>
      f.query.searchPosts({page:1,pageSize:10,query,scope}).total;
    expect(search('sqlite 中','title')).toBe(1);
    expect(search('检索','summary')).toBe(1);
    expect(search('中文全','content')).toBe(0);
    expect(search('摘要检索','summary')).toBe(1);
    expect(search('"foo" OR','content')).toBe(1);
    expect(search('OR %_')).toBe(1);
    expect(search('" OR "')).toBe(0);
    expect((await f.call('/api/admin/posts?title=sqlite&content=foo',f.admin)).data.total).toBe(1);
    const edited = await f.write.editPost(first.id,inputFromPost(first,{title:'更新标题',contentMarkdown:'另一个例子'}),first.version);
    expect(search('sqlite')).toBe(0);
    expect(search('更新标题')).toBe(1);
    f.write.unpublishPost(first.id,edited.version);
    expect(search('更新标题')).toBe(0);
  } finally { f.cleanup(); }
});

test('回收站释放网址。恢复时可改名，彻底删除只级联原文章的评论和点赞',async()=>{
  const f = await operationsFixture();
  try {
    const {admin,call,database:db,post}=f;
    f.siteImport.saveSettings({...f.site.getSettings(),moderateComments:false});
    const path='/posts/sample-post', url='/api/admin/posts/'+post.id;
    await call('/api/comments',admin,{path,content:'根'});
    await call('/api/comments',admin,{path,parentId:1,content:'回复'});
    await call('/api/comments/2/like',admin,{liked:true},'PUT');
    const purge = (version:number,cookie=admin) => call(url+'/permanent',cookie,{version},'DELETE');
    expect((await purge(1)).status).toBe(404);
    expect((await call(url,admin,{version:1},'DELETE')).status).toBe(200);
    expect((await call('/api/admin/posts?trash=1',admin)).data.total).toBe(1);
    expect((await call('/api/admin/posts',admin)).data.total).toBe(0);
    const replacement=await f.write.createPublished(postInput({title:'同网址新文章'}));
    await call('/api/comments',admin,{path,content:'新文章评论'});
    expect((await call('/api/comments?path='+path)).data.total).toBe(1);
    expect((await call(url+'/restore',admin,{version:2})).status).toBe(409);
    expect((await call(url+'/restore',admin,{version:2,slug:'restored'})).status).toBe(200);
    expect(f.repository.getById(post.id)).toMatchObject({slug:'restored',version:3,status:'draft',deletedAt:null});
    expect((await purge(3)).status).toBe(404);
    f.write.publishPost(post.id,3);
    expect((await call('/api/comments?path=/posts/restored')).data.total).toBe(2);
    f.write.softDeletePost(post.id,4);
    expect((await purge(5,'')).status).toBe(401);
    expect((await purge(5,(await f.login('reader')).cookie)).status).toBe(403);
    expect((await purge(4)).status).toBe(409);
    expect((await purge(5)).status).toBe(200);
    expect(f.repository.getById(post.id)).toBeNull();
    expect(f.repository.getPublicBySlug(post.slug)!.id).toBe(replacement.id);
    expect(db.query("SELECT content FROM comments").all()).toEqual([{content:'新文章评论'}]);
    expect(db.query("SELECT * FROM comment_likes").all()).toHaveLength(0);
    expect(db.query("SELECT * FROM audit_logs WHERE action IN ('posts.restore','posts.purge')").all()).toHaveLength(2);
    db.query("INSERT INTO posts_fts(posts_fts,rank) VALUES('integrity-check',1)").run();
    expect(db.check().ok).toBe(true);
  } finally { f.cleanup(); }
});

test('日志保留按表隔离，0 不清理，分批处理，保留截止时刻及今日额度',async()=>{
  const f=await operationsFixture();
  try {
    const {call,admin,database:db,operations}=f;
    const path='/api/admin/log-retention';
    expect((await call(path,admin)).data).toEqual({viewsDays:400,auditDays:365,chatDays:90});
    const config={viewsDays:2,auditDays:0,chatDays:1};
    expect((await call(path,(await f.login('reader')).cookie,config,'PUT')).status).toBe(403);
    for(const chatDays of [-1,0.5,'1',3651]) expect((await call(path,admin,{...config,chatDays},'PUT')).status).toBe(400);
    expect((await call(path,admin,config,'PUT')).data).toEqual(config);
    db.query(`WITH RECURSIVE ids(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM ids WHERE n<1001)
      INSERT INTO page_views SELECT CAST(n AS TEXT),'v','/','other','2026-01-01T00:00:00.000Z' FROM ids`).run();
    db.query("INSERT INTO audit_logs(action,created_at) VALUES('old','2025-01-01T00:00:00.000Z')").run();
    for (const time of ['2026-01-02T23:59:59.999Z','2026-01-03T00:00:00.000Z','2026-01-04T00:00:00.000Z']) {
      db.query(`INSERT INTO chat_usage(request_id,model_id,elapsed_ms,model_calls,tool_calls,usage_json,tools_json,status,created_at)
        VALUES(?,'test',1,1,0,'[]','[]','answer',?)`).run(time,time);
    }
    const now=Date.parse('2026-01-04T00:00:00.000Z');
    expect(operations.logs.sweep(now)).toBe(true);
    expect(db.query("SELECT * FROM page_views").all()).toHaveLength(1);
    expect(operations.logs.sweep(now)).toBe(false);
    expect(db.query("SELECT * FROM page_views").all()).toHaveLength(0);
    expect(db.query("SELECT * FROM audit_logs WHERE action='old'").all()).toHaveLength(1);
    expect(db.query("SELECT * FROM chat_usage").all()).toHaveLength(2);
  } finally { f.cleanup(); }
});
