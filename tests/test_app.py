import os
import tempfile
import threading
import time
import json
import io
import re
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

# Never load a real key or database in regression tests.
os.environ.update(APP_USERS='admin:test-admin-password,bob:test-bob-password',
                  SECRET_KEY='isolated-test-session-key',DB_PATH=tempfile.mktemp(suffix='.db'),
                  OPENAI_API_KEY='test-key',SIGNUP_ENABLED='0',SIGNUP_CODE='',COOKIE_SECURE='0',TRUST_PROXY='0')
import app as m
import pytest

@pytest.fixture(autouse=True)
def reset(tmp_path, monkeypatch):
    monkeypatch.setattr(m,'DB_PATH',str(tmp_path/'test.db'))
    m.init_db()
    monkeypatch.setattr(m,'SIGNUP_ENABLED',False)
    monkeypatch.setattr(m,'DAILY_LIMIT',300)
    monkeypatch.setattr(m,'DAILY_TOKEN_LIMIT',2000000)
    yield
    # Every background job used by tests must finish before leaving its database.


def client(user='admin'):
    c=m.app.test_client()
    with m.app.test_request_context():
        stamp,admin=m.credential_stamp(user)
    with c.session_transaction() as sess:
        sess.update(auth=True,user=user,admin=admin,stamp=stamp)
    return c


def unit(c, content='수학에서 함수는 입력값마다 하나의 출력값을 대응시킨다.',subject='수학'):
    r=c.post('/api/units',json={'title':'테스트 단원','content':content*3,'subject':subject})
    assert r.status_code==200,r.json
    return r.json['unit']['id']


def quiz(owner='admin',kind='short',answer=None,uid=None):
    if uid is None: uid=unit(client(owner))
    with m.app.app_context():
        db=m.get_db()
        qid=db.execute("INSERT INTO quiz_sets(owner,mode,unit_ids,title,created_at) VALUES(?,?,?,?,?)",(owner,'initial',json.dumps([uid]),'test',m.now())).lastrowid
        q={'unit_id':uid,'type':kind,'topic':'함수','question':'답은 무엇입니까?','choices':['a','b','c'] if kind=='mcq' else [],'prompts':[],
           'answer':answer if answer is not None else {'text':'x+1','accepted':[]},'explanation':'본문을 확인하세요.','evidence':'수학에서 함수는 입력값마다 하나의 출력값을 대응시킨다.','difficulty':2}
        m.insert_questions(db,qid,[q]); db.commit()
        question=db.execute('SELECT id FROM questions WHERE quiz_set_id=?',(qid,)).fetchone()[0]
    return uid,qid,question


def wait_job(c,r):
    assert r.status_code==202,r.json
    for _ in range(200):
        out=c.get('/api/jobs/'+r.json['job_id'])
        if out.json['status']=='done': return out.json
        time.sleep(.01)
    pytest.fail('job timed out')


@pytest.mark.parametrize('truth,wrong',[('x+1','x-1'),('-3','3'),('1.5','15'),('a/b','ab'),('A','a')])
def test_math_is_not_auto_accepted(truth,wrong):
    _,_,qid=quiz(answer={'text':truth,'accepted':[]})
    with patch.object(m,'call_ai',return_value={'correct':False,'feedback':'오답'}) as ai:
        r=client().post('/api/answer',json={'question_id':qid,'answer':wrong})
    assert r.status_code==200,r.json
    assert not r.json['result']['is_correct']
    ai.assert_called_once()


def test_evidence_preserves_sign_and_short_fragments():
    assert not m.evidence_ok('함수의 정의는 y=x-12345678',m.norm('함수의 정의는 y=x+12345678'))
    assert not m.evidence_ok('수학에서 함수는 대응이다…거짓',m.norm('수학에서 함수는 대응이다'))
    assert m.evidence_ok('수학에서 함수는 대응이다',m.norm('수학에서 함수는 대응이다'))


def test_evidence_rejects_a_copied_line_instead_of_a_focused_excerpt():
    sentences = [f'이것은 {i}번째 설명 문장입니다.' for i in range(3)]
    copied_line = ' '.join(sentences)
    assert not m.evidence_ok(copied_line, m.norm(copied_line))
    assert m.evidence_ok(sentences[1], m.norm(copied_line))


def test_ocr_upload_validates_images_and_returns_text():
    c = client()
    jpeg = b'\xff\xd8\xff' + b'compressed-image'
    with patch.object(m, 'call_ocr', return_value='첫 번째 페이지\n\n둘째 페이지') as ocr:
        r = c.post('/api/ocr', data={
            'images': [(io.BytesIO(jpeg), 'page-1.jpg'), (io.BytesIO(jpeg), 'page-2.jpg')]
        }, content_type='multipart/form-data')
    assert r.status_code == 200, r.json
    assert r.json == {'text': '첫 번째 페이지\n\n둘째 페이지', 'pages': 2}
    assert len(ocr.call_args.args[0]) == 2


def test_ocr_upload_rejects_non_image_content():
    r = client().post('/api/ocr', data={
        'images': (io.BytesIO(b'not-an-image'), 'page.txt')
    }, content_type='multipart/form-data')
    assert r.status_code == 400


def test_call_ocr_sends_multiple_images_in_order():
    payload = json.dumps({'pages': [
        {'page': 1, 'text': '첫 번째 본문'}, {'page': 2, 'text': '둘째 본문'}
    ]}, ensure_ascii=False)
    response = SimpleNamespace(
        usage=SimpleNamespace(prompt_tokens=120, completion_tokens=30, total_tokens=150),
        choices=[SimpleNamespace(finish_reason='stop', message=SimpleNamespace(content=payload, refusal=None))],
    )
    create = MagicMock(return_value=response)
    fake = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    with m.app.test_request_context():
        m.session.update(auth=True, user='admin', admin=True)
        with patch.object(m, 'client', return_value=fake):
            text = m.call_ocr([(b'one', 'image/jpeg'), (b'two', 'image/png')])
    assert text == '첫 번째 본문\n\n둘째 본문'
    content = create.call_args.kwargs['messages'][0]['content']
    assert [part['image_url']['url'].split(';', 1)[0] for part in content[1:]] == [
        'data:image/jpeg', 'data:image/png'
    ]


def test_quiz_prompt_treats_content_as_scope_not_visible_passage():
    prompt = m.quiz_system_for([{'subject': '역사'}])
    assert '출제 범위' in prompt
    assert '학습자가 본문을 보고 풀고 있다고 가정하지 마십시오' in prompt
    assert '줄바꿈 단위 한 줄이나 문단 전체를 복사하지 말고' in prompt


def test_isolation_every_access_path():
    uid,qid,question=quiz()
    b=client('bob')
    for path in ['/api/units','/api/quizzes']:
        r=b.get(path); assert r.status_code==200 and not next(iter(r.json.values()))
    assert b.get('/api/stats').json=={'units':[],'topics':[],'wrong':[]}
    assert b.get('/api/export').json['units']==[]
    for path in [f'/api/units/{uid}',f'/api/quiz/{qid}']:
        assert b.get(path).status_code==404
        assert b.delete(path).status_code==404
    assert b.post('/api/answer',json={'question_id':question,'answer':'x+1'}).status_code==404
    r=b.post('/api/quiz',json={'unit_ids':[uid],'mode':'retry'},headers={'Idempotency-Key':'isolation-key-123'})
    assert wait_job(b,r)['http_status']==404


def test_brand_assets_and_manifest_are_served():
    asset = m.app.test_client().get('/assets/brand/onstudy-wordmark.webp')
    manifest = m.app.test_client().get('/manifest.webmanifest')
    assert asset.status_code == 200 and asset.mimetype == 'image/webp'
    assert manifest.status_code == 200 and manifest.mimetype == 'application/manifest+json'


def test_react_frontend_and_hashed_assets_are_served():
    c = m.app.test_client()
    index = c.get('/')
    assert index.status_code == 200
    html = index.get_data(as_text=True)
    assert '<div id="root"></div>' in html
    match = re.search(r'src="(/react/assets/[^"]+\.js)"', html)
    assert match
    asset = c.get(match.group(1))
    assert asset.status_code == 200
    assert 'javascript' in asset.mimetype


def test_login_not_global_and_persistent():
    a=m.app.test_client()
    for _ in range(5):
        assert a.post('/api/login',json={'username':'nobody','password':'wrong'},environ_base={'REMOTE_ADDR':'10.0.0.1'}).status_code==401
    assert a.post('/api/login',json={'username':'nobody','password':'wrong'},environ_base={'REMOTE_ADDR':'10.0.0.1'}).status_code==429
    # Another account, another IP remain usable; opening another client doesn't reset limits.
    assert a.post('/api/login',json={'username':'admin','password':'test-admin-password'},environ_base={'REMOTE_ADDR':'10.0.0.2'}).status_code==200
    assert m.app.test_client().post('/api/login',json={'username':'nobody','password':'wrong'},environ_base={'REMOTE_ADDR':'10.0.0.1'}).status_code==429


def test_signup_closed_and_origin_check():
    c=m.app.test_client()
    assert not c.get('/api/me').json['signup_open']
    assert c.post('/api/signup',json={'username':'test','password':'1234567890'}).status_code==403
    assert c.post('/api/login',json={},headers={'Origin':'https://evil.example'}).status_code==403
    assert c.post('/').status_code==405


def test_session_revocation(monkeypatch):
    c=client()
    monkeypatch.setitem(m.USERS,'admin','changed-password')
    assert c.get('/api/units').status_code==401


def test_atomic_call_budget():
    m.DAILY_LIMIT=1
    gate=threading.Barrier(6)
    def reserve(_):
        with m.app.test_request_context():
            m.session.update(auth=True,user='admin',admin=True)
            gate.wait()
            try:return m.reserve_call('test',100)
            except m.ApiError as e:return e.status
    with ThreadPoolExecutor(max_workers=6) as pool: results=list(pool.map(reserve,range(6)))
    assert results.count(429)==5
    with m.app.app_context(): assert m.get_db().execute('SELECT COUNT(*) FROM ai_calls').fetchone()[0]==1


def test_token_budget_and_failure_reserved(monkeypatch):
    with m.app.test_request_context():
        m.session.update(auth=True,user='admin',admin=True)
        token=m.reserve_call('test',100)
        m.finish_call(token)
        row=m.get_db().execute('SELECT * FROM ai_calls').fetchone()
        assert row['status']=='failed' and row['reserved_tokens']>0
        monkeypatch.setattr(m,'DAILY_TOKEN_LIMIT',row['reserved_tokens'])
        with pytest.raises(m.ApiError):m.reserve_call('test',100)


def test_duplicate_answer_calls_ai_once():
    _,_,qid=quiz()
    entered=threading.Event();release=threading.Event()
    def grade(*a):entered.set();release.wait(3);return {'correct':False,'feedback':'오답'}
    with patch.object(m,'call_ai',side_effect=grade) as ai,ThreadPoolExecutor(max_workers=2) as pool:
        future=pool.submit(lambda:client().post('/api/answer',json={'question_id':qid,'answer':'x-1'}))
        assert entered.wait(2)
        second=client().post('/api/answer',json={'question_id':qid,'answer':'x-1'})
        assert second.status_code==409
        release.set();assert future.result().status_code==200
    ai.assert_called_once()
    with m.app.app_context():assert m.get_db().execute('SELECT COUNT(*) FROM attempts').fetchone()[0]==1


def test_revision_invalidates_old_questions():
    c=client();uid,qid,question=quiz()
    assert c.put('/api/units/'+str(uid),json={'subject':'수학','title':'변경','content':'변경된 본문은 원래 본문과 다른 내용입니다.'*3}).status_code==200
    assert c.get('/api/quiz/'+str(qid)).status_code==200
    assert c.post('/api/answer',json={'question_id':question,'answer':'x+1'}).status_code==409
    assert c.get('/api/stats').json['topics']==[]


def test_delete_mixed_quiz_updates_ids():
    c=client();uid,qid,_=quiz();uid2=unit(c)
    with m.app.app_context():
        db=m.get_db();db.execute('UPDATE quiz_sets SET unit_ids=? WHERE id=?',(json.dumps([uid,uid2]),qid))
        db.execute('INSERT INTO questions(quiz_set_id,unit_id,position,type,topic,question,choices_json,prompts_json,answer_json,explanation,evidence) SELECT quiz_set_id,?,1,type,topic,question,choices_json,prompts_json,answer_json,explanation,evidence FROM questions WHERE quiz_set_id=?',(uid2,qid));db.commit()
    assert c.delete('/api/units/'+str(uid)).status_code==200
    assert c.get('/api/quiz/'+str(qid)).json['quiz']['unit_ids']==[uid2]


def test_jobs_idempotent_and_owner_scoped():
    c=client();uid=unit(c)
    calls=[]
    def fake(unit):calls.append(unit['id']);return unit
    body={'force':True};headers={'Idempotency-Key':'test-job-key-123456'}
    with patch.object(m,'generate_guide',side_effect=fake):
        r=c.post(f'/api/units/{uid}/guide',json=body,headers=headers)
        assert wait_job(c,r)['http_status']==200
        again=c.post(f'/api/units/{uid}/guide',json=body,headers=headers)
        assert r.json==again.json
        assert c.post(f'/api/units/{uid}/guide',json={'force':False},headers=headers).status_code==409
        assert client('bob').get('/api/jobs/'+r.json['job_id']).status_code==404
    assert calls==[uid]


def test_migration_idempotent_preserves_records():
    quiz()
    with m.app.app_context():
        before={t:m.get_db().execute('SELECT COUNT(*) FROM '+t).fetchone()[0] for t in ['units','quiz_sets','questions']}
    m.init_db();m.init_db()
    with m.app.app_context():
        assert before=={t:m.get_db().execute('SELECT COUNT(*) FROM '+t).fetchone()[0] for t in before}
        assert m.get_db().execute('PRAGMA integrity_check').fetchone()[0]=='ok'


def test_ai_output_cap_and_accounting():
    resp=SimpleNamespace(usage=SimpleNamespace(prompt_tokens=12,completion_tokens=4,total_tokens=16),choices=[SimpleNamespace(finish_reason='stop',message=SimpleNamespace(content='{"ok":true}',refusal=None))])
    fake=SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=lambda **kw: resp)))
    with m.app.test_request_context():
        m.session.update(auth=True,user='admin',admin=True)
        with patch.object(m,'client',return_value=fake):assert m.call_ai('test','system','user','test',{})=={'ok':True}
        row=m.get_db().execute('SELECT * FROM ai_calls').fetchone()
        assert row['total_tokens']==16 and row['reserved_tokens']==0 and row['status']=='succeeded'


def test_generated_quiz_revision_and_shortfall():
    c=client();uid=unit(c)
    with m.app.app_context():
        db=m.get_db();db.execute('UPDATE units SET topics_json=? WHERE id=?',(json.dumps(['함수']),uid));db.commit()
    question={'type':'mcq','unit_id':uid,'topic':'함수','question':'함수의 특징은 무엇인가?','choices':['대응','색상','위치','온도'],
              'prompts':[],'answer_index':0,'answer_seq':[],'answer_text':'','accepted':[],'explanation':'함수는 대응이다.',
              'evidence':'수학에서 함수는 입력값마다 하나의 출력값을 대응시킨다.','difficulty':2}
    with patch.object(m,'call_ai',return_value={'questions':[question]}):
        r=c.post('/api/quiz',json={'unit_ids':[uid],'mode':'initial','counts':{'mcq':2}},headers={'Idempotency-Key':'create-quiz-test-123'})
        out=wait_job(c,r)
    assert out['http_status']==200,out
    assert out['result']['missing']=={'mcq':1}
    q=c.get('/api/quiz/'+str(out['result']['quiz_id'])).json['quiz']['questions'][0]
    assert 'answer' not in q
    assert c.post('/api/answer',json={'question_id':q['id'],'answer':0}).json['result']['is_correct']


@pytest.mark.parametrize(('legacy_type', 'react_type'), [('order', 'sequence'), ('cause_effect', 'matching')])
def test_legacy_question_types_are_normalized_for_react(legacy_type, react_type):
    c=client();_,qid,question=quiz()
    with m.app.app_context():
        db=m.get_db();db.execute('UPDATE questions SET type=? WHERE id=?',(legacy_type,question));db.commit()
    question_data=c.get(f'/api/quiz/{qid}').json['quiz']['questions'][0]
    assert question_data['type']==react_type


def test_exclusion_removes_stats_and_retry():
    c=client();uid,_,question=quiz(kind='mcq',answer=0)
    assert c.post('/api/answer',json={'question_id':question,'answer':1}).status_code==200
    assert c.get('/api/stats').json['wrong']
    assert client('bob').post(f'/api/questions/{question}/exclude',json={}).status_code==404
    assert c.post(f'/api/questions/{question}/exclude',json={}).status_code==200
    assert not c.get('/api/stats').json['wrong']
    assert not c.get('/api/stats').json['topics']


def test_guide_compare_and_swap_rejects_concurrent_edit():
    c=client();uid=unit(c)
    def fake(*args):
        with m.app.app_context():
            db=m.get_db();db.execute('UPDATE units SET revision=revision+1 WHERE id=?',(uid,));db.commit()
        return {'topics':['함수']}
    with patch.object(m,'call_ai',side_effect=fake):
        r=c.post(f'/api/units/{uid}/guide',json={},headers={'Idempotency-Key':'guide-concurrent-123'})
        assert wait_job(c,r)['http_status']==409


def test_password_change_invalidates_other_session(monkeypatch):
    monkeypatch.setattr(m,'SIGNUP_ENABLED',True)
    c=m.app.test_client()
    assert c.post('/api/signup',json={'username':'student','password':'initial-password'}).status_code==200
    b=m.app.test_client();assert b.post('/api/login',json={'username':'student','password':'initial-password'}).status_code==200
    assert c.post('/api/password',json={'old_password':'initial-password','new_password':'changed-password'}).status_code==200
    assert b.get('/api/units').status_code==401
    assert c.get('/api/units').status_code==200
