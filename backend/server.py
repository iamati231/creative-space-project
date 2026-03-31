"""
CreativeSpace CMS Backend - Python FastAPI
Replaces the Java Spring Boot backend.
"""
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Form
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING
import bcrypt
from jose import jwt, JWTError
from datetime import datetime, timedelta, timezone
import os
import json
import uuid

# ── Environment ─────────────────────────────────────────────────────────────────
MONGO_URL = os.environ.get('MONGO_URL', 'mongodb://localhost:27017')
DB_NAME = os.environ.get('DB_NAME', 'creativespace')
JWT_SECRET = os.environ.get('JWT_SECRET', 'creativespace-jwt-secret-2026')
JWT_ALGORITHM = 'HS256'
JWT_EXPIRY_HOURS = 24 * 7
UPLOAD_DIR = '/app/backend/uploads'
os.makedirs(UPLOAD_DIR, exist_ok=True)

app = FastAPI(title='CreativeSpace CMS API')
app.add_middleware(
    CORSMiddleware,
    allow_origins=['*'],
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)

# ── MongoDB ──────────────────────────────────────────────────────────────────────
client = None
db = None

@app.on_event('startup')
async def startup():
    global client, db
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    await init_indexes()
    await seed_data()

@app.on_event('shutdown')
async def shutdown():
    if client:
        client.close()

async def init_indexes():
    await db.settings.create_index([('key', ASCENDING)], unique=True)
    await db.users.create_index([('username', ASCENDING)], unique=True)
    await db.translations.create_index([('key', ASCENDING), ('lang_code', ASCENDING)])
    await db.languages.create_index([('code', ASCENDING)], unique=True)

# ── Auth ─────────────────────────────────────────────────────────────────────────
security = HTTPBearer()

def create_token(username: str) -> str:
    payload = {
        'sub': username,
        'iat': datetime.now(timezone.utc),
        'exp': datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRY_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    token = credentials.credentials
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        username = payload.get('sub')
        if not username:
            raise HTTPException(status_code=401, detail='Invalid token')
        user = await db.users.find_one({'username': username})
        if not user:
            raise HTTPException(status_code=401, detail='User not found')
        return user
    except JWTError:
        raise HTTPException(status_code=401, detail='Invalid token')

class LoginRequest(BaseModel):
    username: str
    password: str

@app.post('/api/auth/login')
async def login(body: LoginRequest):
    user = await db.users.find_one({'username': body.username})
    if not user or not bcrypt.checkpw(body.password.encode(), user['password_hash'].encode()):
        raise HTTPException(status_code=401, detail={'success': False, 'message': 'Ungültige Anmeldedaten'})
    token = create_token(body.username)
    return {'success': True, 'token': token, 'username': body.username}

# ── Public Settings ───────────────────────────────────────────────────────────────
@app.get('/api/public/content')
async def get_public_content(lang: str = 'de'):
    cursor = db.settings.find({'category': 'CONTENT'})
    result = {}
    async for doc in cursor:
        result[doc['key']] = doc['value']
    return {'success': True, 'data': result}

@app.get('/api/public/branding')
async def get_public_branding():
    cursor = db.settings.find({'category': 'BRANDING'})
    result = {}
    async for doc in cursor:
        result[doc['key']] = doc['value']
    return {'success': True, 'data': result}

@app.get('/api/public/settings')
async def get_public_settings():
    cursor = db.settings.find({'category': 'SYSTEM'})
    result = {}
    async for doc in cursor:
        result[doc['key']] = doc['value']
    return {'success': True, 'data': result}

@app.get('/api/public/settings/ui')
async def get_ui_settings():
    result = {'system': {}, 'feature': {}, 'contact': {}, 'branding': {}}
    cat_map = {'SYSTEM': 'system', 'FEATURE': 'feature', 'CONTACT': 'contact', 'BRANDING': 'branding'}
    cursor = db.settings.find({'category': {'$in': list(cat_map.keys())}})
    async for doc in cursor:
        cat = cat_map.get(doc['category'], 'system')
        result[cat][doc['key']] = doc['value']
    return {'success': True, 'data': result}

# ── Admin Settings ────────────────────────────────────────────────────────────────
class SettingUpdate(BaseModel):
    value: str

@app.get('/api/admin/settings')
async def get_admin_settings(user=Depends(get_current_user)):
    cursor = db.settings.find({}, {'_id': 0})
    settings = []
    async for doc in cursor:
        settings.append(doc)
    return {'success': True, 'data': settings}

@app.get('/api/admin/settings/category/{category}')
async def get_settings_by_category(category: str, user=Depends(get_current_user)):
    cursor = db.settings.find({'category': category.upper()}, {'_id': 0})
    settings = []
    async for doc in cursor:
        settings.append(doc)
    return {'success': True, 'data': settings}

@app.put('/api/admin/settings/{key:path}')
async def update_setting(key: str, body: SettingUpdate, user=Depends(get_current_user)):
    await db.settings.update_one(
        {'key': key},
        {'$set': {'value': body.value, 'updated_at': datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )
    return {'success': True, 'data': {'key': key, 'value': body.value}}

# ── Assets ────────────────────────────────────────────────────────────────────────
@app.post('/api/admin/assets/upload')
async def upload_asset(
    file: UploadFile = File(...),
    type: str = Form('logo'),
    user=Depends(get_current_user),
):
    ext = file.filename.rsplit('.', 1)[-1].lower() if '.' in file.filename else 'bin'
    filename = f'{type}.{ext}'
    filepath = os.path.join(UPLOAD_DIR, filename)
    content = await file.read()
    with open(filepath, 'wb') as f:
        f.write(content)
    url = f'/api/public/assets/{filename}'
    key = 'branding.logoUrl' if type == 'logo' else 'branding.faviconUrl'
    await db.settings.update_one({'key': key}, {'$set': {'value': url}}, upsert=True)
    return {'success': True, 'data': {'url': url, 'type': type}}

@app.delete('/api/admin/assets/by-type/{type}')
async def delete_asset_by_type(type: str, user=Depends(get_current_user)):
    key = 'branding.logoUrl' if type == 'logo' else 'branding.faviconUrl'
    setting = await db.settings.find_one({'key': key})
    if setting and setting.get('value'):
        filename = setting['value'].split('/')[-1]
        filepath = os.path.join(UPLOAD_DIR, filename)
        if os.path.exists(filepath):
            os.remove(filepath)
    await db.settings.update_one({'key': key}, {'$set': {'value': ''}}, upsert=True)
    return {'success': True, 'data': {}}

@app.get('/api/public/assets/{filename}')
async def get_asset(filename: str):
    filepath = os.path.join(UPLOAD_DIR, filename)
    if not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail='Asset not found')
    return FileResponse(filepath)

# ── Languages ─────────────────────────────────────────────────────────────────────
@app.get('/api/public/languages')
async def get_languages():
    cursor = db.languages.find({}, {'_id': 0})
    langs = []
    async for doc in cursor:
        langs.append(doc)
    return {'success': True, 'data': langs}

# ── Translations ──────────────────────────────────────────────────────────────────
@app.get('/api/public/translations/{lang_code}')
async def get_translations(lang_code: str):
    cursor = db.translations.find({'lang_code': lang_code}, {'_id': 0})
    result = {}
    async for doc in cursor:
        result[doc['key']] = doc['value']
    return {'success': True, 'data': result}

@app.get('/api/admin/translations')
async def get_all_translations(user=Depends(get_current_user)):
    cursor = db.translations.find({}, {'_id': 0})
    result = {}
    async for doc in cursor:
        lang = doc['lang_code']
        if lang not in result:
            result[lang] = {}
        result[lang][doc['key']] = doc['value']
    return {'success': True, 'data': result}

class TranslationSave(BaseModel):
    key: str
    langCode: str
    value: str
    category: str = 'CONTENT'

@app.post('/api/admin/translations')
async def save_translation(body: TranslationSave, user=Depends(get_current_user)):
    await db.translations.update_one(
        {'key': body.key, 'lang_code': body.langCode},
        {'$set': {'value': body.value, 'category': body.category, 'updated_at': datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )
    return {'success': True, 'data': {'key': body.key, 'langCode': body.langCode}}

@app.delete('/api/admin/translations/{key:path}/{lang_code}')
async def delete_translation(key: str, lang_code: str, user=Depends(get_current_user)):
    await db.translations.delete_one({'key': key, 'lang_code': lang_code})
    return {'success': True, 'data': {}}

class AutoTranslateRequest(BaseModel):
    key: str
    sourceLang: str
    targetLang: str
    category: str = 'CONTENT'

@app.post('/api/admin/translations/auto-translate')
async def auto_translate(body: AutoTranslateRequest, user=Depends(get_current_user)):
    # Get source value
    if body.sourceLang == 'de':
        doc = await db.settings.find_one({'key': body.key})
        source_value = doc['value'] if doc else None
    else:
        doc = await db.translations.find_one({'key': body.key, 'lang_code': body.sourceLang})
        source_value = doc['value'] if doc else None

    if not source_value:
        raise HTTPException(status_code=404, detail={'success': False, 'message': 'Quell-Text nicht gefunden'})

    deepl_key = os.environ.get('DEEPL_API_KEY')
    if not deepl_key:
        raise HTTPException(status_code=503, detail={'success': False, 'message': 'DeepL-API-Key nicht konfiguriert. Bitte in den Einstellungen hinterlegen.'})

    import httpx
    target = body.targetLang.upper() if body.targetLang != 'en' else 'EN-US'
    async with httpx.AsyncClient() as http_client:
        resp = await http_client.post(
            'https://api-free.deepl.com/v2/translate',
            data={'text': source_value, 'source_lang': body.sourceLang.upper(), 'target_lang': target},
            headers={'Authorization': f'DeepL-Auth-Key {deepl_key}'},
        )
        if resp.status_code != 200:
            raise HTTPException(status_code=503, detail={'success': False, 'message': f'DeepL-Fehler: {resp.text}'})
        translated = resp.json()['translations'][0]['text']

    return {'success': True, 'data': {'key': body.key, 'value': translated, 'lang': body.targetLang}}

# ── Contact ───────────────────────────────────────────────────────────────────────
@app.post('/api/contact')
async def submit_contact(
    name: str = Form(...),
    email: str = Form(...),
    subject: str = Form(''),
    message: str = Form(...),
    files: List[UploadFile] = File(default=[]),
):
    file_list = []
    for file in files:
        if file.filename:
            ext = file.filename.rsplit('.', 1)[-1].lower() if '.' in file.filename else 'bin'
            fn = f'contact_{uuid.uuid4().hex[:8]}.{ext}'
            fp = os.path.join(UPLOAD_DIR, fn)
            with open(fp, 'wb') as f:
                f.write(await file.read())
            file_list.append(fn)

    await db.contacts.insert_one({
        'name': name,
        'email': email,
        'subject': subject,
        'message': message,
        'files': file_list,
        'created_at': datetime.now(timezone.utc).isoformat(),
    })
    return {'success': True, 'message': 'Kontaktanfrage wurde erfolgreich gespeichert'}

# ── Seed Data ─────────────────────────────────────────────────────────────────────
async def init_if_absent(key: str, value: str, category: str, description: str = ''):
    await db.settings.update_one(
        {'key': key},
        {'$setOnInsert': {'key': key, 'value': value, 'category': category.upper(), 'description': description}},
        upsert=True,
    )

async def seed_data():
    # Admin user
    admin_exists = await db.users.find_one({'username': 'admin'})
    if not admin_exists:
        pw_hash = bcrypt.hashpw(b'admin123', bcrypt.gensalt()).decode()
        await db.users.insert_one({'username': 'admin', 'password_hash': pw_hash, 'role': 'ADMIN'})

    # Languages
    for code, name in [('de', 'Deutsch'), ('en', 'English')]:
        await db.languages.update_one({'code': code}, {'$setOnInsert': {'code': code, 'name': name}}, upsert=True)

    await seed_settings()

async def seed_settings():
    # MAIL
    await init_if_absent('mail.to', 'admin@example.com', 'MAIL', 'Empfänger-Adresse')
    await init_if_absent('mail.sender', 'noreply@example.com', 'MAIL', 'Absender-Adresse')
    await init_if_absent('mail.subject.prefix', 'Neue Kontaktanfrage', 'MAIL', 'Betreff-Präfix')

    # SYSTEM
    await init_if_absent('site.name', 'CreativeSpace', 'SYSTEM', 'Website-Name')
    await init_if_absent('site.tagline', 'Kreativität trifft Innovation.', 'SYSTEM', 'Tagline')
    await init_if_absent('site.url', 'http://localhost', 'SYSTEM', 'Öffentliche URL')

    # CONTACT
    await init_if_absent('contact.max.files', '5', 'CONTACT', 'Max. Dateianzahl')
    await init_if_absent('contact.max.file.size.mb', '10', 'CONTACT', 'Max. Dateigröße MB')
    await init_if_absent('contact.allowed.types', 'pdf,doc,docx,png,jpg,jpeg,zip', 'CONTACT', 'Erlaubte Typen')

    # FEATURE
    await init_if_absent('feature.blog.enabled', 'true', 'FEATURE', 'Blog aktivieren')
    await init_if_absent('feature.portfolio.enabled', 'true', 'FEATURE', 'Portfolio aktivieren')
    await init_if_absent('feature.contact.upload.enabled', 'true', 'FEATURE', 'Upload aktivieren')

    # BRANDING
    await init_if_absent('branding.logoUrl', '', 'BRANDING', 'Logo URL')
    await init_if_absent('branding.faviconUrl', '', 'BRANDING', 'Favicon URL')
    await init_if_absent('branding.logoText', 'CreativeSpace', 'BRANDING', 'Logo Text')
    await init_if_absent('branding.logoDisplay', 'both', 'BRANDING', 'Logo Anzeige')
    await init_if_absent('branding.logoPosition', 'left', 'BRANDING', 'Logo Position')
    await init_if_absent('branding.logoSize', '42', 'BRANDING', 'Logo Größe px')
    await init_if_absent('branding.theme.mode', 'preset', 'BRANDING', 'Theme Modus')
    await init_if_absent('branding.theme.active', 'business', 'BRANDING', 'Aktives Preset')

    presets = json.dumps([
        {
            'id': 'business',
            'label': 'Business Pro',
            'description': 'Professioneller Look – Vertrauen & Klarheit',
            'values': {
                'branding.primaryColor': '#6366f1',
                'branding.secondaryColor': '#4f46e5',
                'branding.accentColor': '#06b6d4',
                'branding.fontFamily': 'Inter, system-ui, sans-serif',
                'branding.fontHeading': 'Poppins, sans-serif',
                'branding.fontSizeBase': '16px',
                'branding.layoutVariant': 'comfortable',
                'branding.radiusBase': '8px',
                'branding.shadowStrength': 'medium',
            },
        },
        {
            'id': 'minimal',
            'label': 'Minimal',
            'description': 'Reduziert & fokussiert – weniger ist mehr',
            'values': {
                'branding.primaryColor': '#334155',
                'branding.secondaryColor': '#475569',
                'branding.accentColor': '#0ea5e9',
                'branding.fontFamily': 'Source Sans 3, sans-serif',
                'branding.fontHeading': 'Oswald, sans-serif',
                'branding.fontSizeBase': '15px',
                'branding.layoutVariant': 'compact',
                'branding.radiusBase': '4px',
                'branding.shadowStrength': 'soft',
            },
        },
        {
            'id': 'creative',
            'label': 'Creative',
            'description': 'Mutig, bunt & energiegeladen',
            'values': {
                'branding.primaryColor': '#f97316',
                'branding.secondaryColor': '#ef4444',
                'branding.accentColor': '#f59e0b',
                'branding.fontFamily': 'Work Sans, sans-serif',
                'branding.fontHeading': 'Playfair Display, serif',
                'branding.fontSizeBase': '17px',
                'branding.layoutVariant': 'comfortable',
                'branding.radiusBase': '20px',
                'branding.shadowStrength': 'strong',
            },
        },
        {
            'id': 'ocean',
            'label': 'Ocean Breeze',
            'description': 'Frisch & modern – Türkis meets Blau',
            'values': {
                'branding.primaryColor': '#0ea5e9',
                'branding.secondaryColor': '#14b8a6',
                'branding.accentColor': '#22c55e',
                'branding.fontFamily': 'DM Sans, sans-serif',
                'branding.fontHeading': 'Montserrat, sans-serif',
                'branding.fontSizeBase': '16px',
                'branding.layoutVariant': 'comfortable',
                'branding.radiusBase': '12px',
                'branding.shadowStrength': 'medium',
            },
        },
        {
            'id': 'forest',
            'label': 'Forest Calm',
            'description': 'Natürlich & entspannt in Grüntönen',
            'values': {
                'branding.primaryColor': '#16a34a',
                'branding.secondaryColor': '#22c55e',
                'branding.accentColor': '#84cc16',
                'branding.fontFamily': 'Nunito, sans-serif',
                'branding.fontHeading': 'Merriweather, serif',
                'branding.fontSizeBase': '16px',
                'branding.layoutVariant': 'comfortable',
                'branding.radiusBase': '15px',
                'branding.shadowStrength': 'medium',
            },
        },
    ])
    await init_if_absent('branding.theme.presets', presets, 'BRANDING', 'Theme Presets JSON')

    # Colors
    await init_if_absent('branding.primaryColor', '#6366f1', 'BRANDING', 'Primärfarbe')
    await init_if_absent('branding.secondaryColor', '#8b5cf6', 'BRANDING', 'Sekundärfarbe')
    await init_if_absent('branding.accentColor', '#ec4899', 'BRANDING', 'Akzentfarbe')
    await init_if_absent('branding.backgroundColor', '#0f172a', 'BRANDING', 'Hintergrundfarbe')
    await init_if_absent('branding.surfaceColor', '#1e293b', 'BRANDING', 'Oberflächenfarbe')
    await init_if_absent('branding.textColor', '#f1f5f9', 'BRANDING', 'Textfarbe')
    await init_if_absent('branding.textMutedColor', '#94a3b8', 'BRANDING', 'Gedämpfte Textfarbe')

    # Typography
    await init_if_absent('branding.fontFamily', 'Inter, system-ui, sans-serif', 'BRANDING', 'Hauptschriftart')
    await init_if_absent('branding.fontHeading', 'Poppins, sans-serif', 'BRANDING', 'Überschriftenschriftart')
    await init_if_absent('branding.fontSizeBase', '16px', 'BRANDING', 'Basisschriftgröße')
    await init_if_absent('branding.layoutVariant', 'comfortable', 'BRANDING', 'Layout-Variante')
    await init_if_absent('branding.sectionSpacing', '100px', 'BRANDING', 'Abschnittsabstand')
    await init_if_absent('branding.radiusBase', '15px', 'BRANDING', 'Border-Radius')
    await init_if_absent('branding.shadowStrength', 'medium', 'BRANDING', 'Schattenstärke')

    # CONTENT
    await init_if_absent('content.header.brand', 'CreativeSpace', 'CONTENT', 'Website-Name in Navigation')
    await init_if_absent('content.header.navLinks',
        '[{"label":"Home","href":"#hero"},{"label":"Über uns","href":"#about"},{"label":"Leistungen","href":"#services"},{"label":"Portfolio","href":"#portfolio"},{"label":"Blog","href":"#blog"},{"label":"Kontakt","href":"#contact"}]',
        'CONTENT', 'Navigationslinks')
    await init_if_absent('content.hero.title', 'Wir gestalten digitale Erlebnisse, die begeistern', 'CONTENT', 'Hero-Überschrift')
    await init_if_absent('content.hero.subtitle',
        'Innovative Webdesigns und kreative Lösungen für Ihr Unternehmen. Mit Leidenschaft für das Detail schaffen wir einzigartige digitale Präsenzen.',
        'CONTENT', 'Hero-Untertitel')
    await init_if_absent('content.hero.buttons',
        '{"primary":{"label":"Kontakt aufnehmen","href":"#contact"},"secondary":{"label":"Portfolio entdecken","href":"#portfolio"}}',
        'CONTENT', 'Hero-Buttons')
    await init_if_absent('content.about.sectionTitle', 'Über uns', 'CONTENT', 'Über-uns-Titel')
    await init_if_absent('content.about.heading', 'Kreativität trifft Technologie', 'CONTENT', 'Über-uns-Überschrift')
    await init_if_absent('content.about.badge', '⭐ Top Rated Agency', 'CONTENT', 'Badge-Text')
    await init_if_absent('content.about.paragraphs',
        '["Unser kreatives Team besteht aus leidenschaftlichen Designern und Entwicklern, die sich auf außergewöhnliche digitale Erlebnisse spezialisiert haben.","Seit unserer Gründung arbeiten wir mit Unternehmen aller Größen und Branchen zusammen."]',
        'CONTENT', 'Absätze')
    await init_if_absent('content.about.stats',
        '[{"value":"150+","label":"Projekte"},{"value":"50+","label":"Kunden"},{"value":"8+","label":"Jahre"}]',
        'CONTENT', 'Statistiken')
    await init_if_absent('content.about.button', '{"label":"Mehr erfahren","href":"#contact"}', 'CONTENT', 'Button')
    await init_if_absent('content.about.image',
        '{"src":"https://images.unsplash.com/photo-1522071820081-009f0129c71c?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80","alt":"Team bei der Arbeit"}',
        'CONTENT', 'Bild')
    await init_if_absent('content.services.sectionTitle', 'Unsere Leistungen', 'CONTENT', 'Leistungen-Titel')
    await init_if_absent('content.services.items',
        '[{"icon":"fas fa-desktop","title":"Webdesign","text":"Moderne, responsive Websites für alle Geräte mit optimaler User Experience.","delay":100},{"icon":"fas fa-code","title":"Entwicklung","text":"Maßgeschneiderte Lösungen von Landing Pages bis komplexen Webplattformen.","delay":200},{"icon":"fas fa-chart-line","title":"SEO & Marketing","text":"Mehr Sichtbarkeit durch professionelle Suchmaschinenoptimierung.","delay":300}]',
        'CONTENT', 'Leistungskarten')
    await init_if_absent('content.portfolio.sectionTitle', 'Unser Portfolio', 'CONTENT', 'Portfolio-Titel')
    await init_if_absent('content.portfolio.slides',
        '[{"bg":"https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80","title":"Website-Relaunch","subtitle":"Responsive Design mit Shop-Integration","tag":"E-Commerce"},{"bg":"https://images.unsplash.com/photo-1461749280684-dccba630e2f6?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80","title":"Tech-Branding","subtitle":"Logo + Corporate Design + Website","tag":"Branding"},{"bg":"https://images.unsplash.com/photo-1517433456452-f9633a875f6f?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80","title":"App-Entwicklung","subtitle":"Dashboard + Analyse-Funktionen","tag":"Development"}]',
        'CONTENT', 'Portfolio-Slides')
    await init_if_absent('content.blog.sectionTitle', 'Blog & News', 'CONTENT', 'Blog-Titel')
    await init_if_absent('content.blog.readMoreLabel', 'Weiterlesen →', 'CONTENT', 'Weiterlesen-Label')
    await init_if_absent('content.blog.posts',
        '[{"image":"https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=600&q=80","date":"06.03.2026","author":"Anna Schmidt","title":"Webdesign-Trends 2026","excerpt":"Die Zukunft des Webdesigns mit KI-gestützten Tools und 3D-Elementen."},{"image":"https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=600&q=80","date":"05.03.2026","author":"Max Müller","title":"User Experience ist König","excerpt":"Warum UX wichtiger ist als je zuvor und wie du sie verbesserst."}]',
        'CONTENT', 'Blog-Beiträge')
    await init_if_absent('content.contact.sectionTitle', 'Kontakt', 'CONTENT', 'Kontakt-Titel')
    await init_if_absent('content.contact.heading', 'Lassen Sie uns zusammenarbeiten', 'CONTENT', 'Kontakt-Überschrift')
    await init_if_absent('content.contact.subtext', 'Haben Sie ein Projekt? Kontaktieren Sie uns!', 'CONTENT', 'Kontakt-Untertext')
    await init_if_absent('content.contact.info',
        '{"address":"Berlin, Deutschland","phone":"+49 30 12345678","email":"hello@creativespace.de"}',
        'CONTENT', 'Kontaktdaten')
    await init_if_absent('content.contact.socials',
        '[{"icon":"fab fa-facebook-f","href":"#"},{"icon":"fab fa-twitter","href":"#"},{"icon":"fab fa-instagram","href":"#"},{"icon":"fab fa-linkedin-in","href":"#"}]',
        'CONTENT', 'Soziale Medien')
    await init_if_absent('content.contact.form',
        '{"namePlaceholder":"Name *","emailPlaceholder":"E-Mail *","subjectPlaceholder":"Betreff (optional)","messagePlaceholder":"Nachricht *","dropzoneText":"Dateien hierher ziehen oder klicken","dropzoneDragging":"Dateien hier ablegen!","dropzoneHint":"Erlaubt: {{types}} • max. {{maxSizeMb}}MB • bis zu {{maxFiles}} Dateien","uploadLabel":"Dokumente anhängen (optional)","submitLabel":"Nachricht senden","sendingLabel":"Sendet...","successMsg":"Nachricht erfolgreich gesendet!"}',
        'CONTENT', 'Formular-Texte')
    await init_if_absent('content.footer.brand', 'CreativeSpace', 'CONTENT', 'Footer-Markenname')
    await init_if_absent('content.footer.tagline', 'Kreativität trifft Innovation.', 'CONTENT', 'Footer-Tagline')
    await init_if_absent('content.footer.copyright', '© 2026 CreativeSpace. Alle Rechte vorbehalten.', 'CONTENT', 'Copyright')
    await init_if_absent('content.footer.navLinks',
        '[{"label":"Home","href":"#hero"},{"label":"Über uns","href":"#about"},{"label":"Leistungen","href":"#services"},{"label":"Portfolio","href":"#portfolio"},{"label":"Blog","href":"#blog"},{"label":"Kontakt","href":"#contact"}]',
        'CONTENT', 'Footer-Links')
    await init_if_absent('content.footer.socials',
        '[{"icon":"fab fa-facebook-f","href":"#"},{"icon":"fab fa-twitter","href":"#"},{"icon":"fab fa-instagram","href":"#"},{"icon":"fab fa-linkedin-in","href":"#"}]',
        'CONTENT', 'Footer-Soziale Medien')

    # Page Builder block order
    await init_if_absent('content.page.blockOrder',
        '[{"id":"hero","enabled":true},{"id":"about","enabled":true},{"id":"services","enabled":true},{"id":"portfolio","enabled":true},{"id":"blog","enabled":true},{"id":"contact","enabled":true}]',
        'CONTENT', 'Seiten-Block-Reihenfolge')
