"""Hide a person's private details before CV text is sent to any AI.

Only the CV's content may leave for the AI provider. The name, email, phone, personal links,
street address, date of birth, ID numbers, personal facts (marital status, religion and so
on) and the whole references section are replaced with labels such as [name]. Job titles,
employers, schools, dates, skills, city and country stay, because matching needs them.

Everything here is plain rules: no AI, nothing leaves the server. The stored CV and what
people see in the app don't change. Rules can miss a detail written in an unusual way, and
the privacy page says so.
"""

import re
import unicodedata
from collections.abc import Iterable, Sequence
from typing import Any

from app.core.social import SITES, is_social, site_of
from app.services.parsing import heading_key, in_reading_order
from app.services.profile import COUNTRIES, US_STATES

NAME, EMAIL, PHONE, LINK = "[name]", "[email]", "[phone]", "[link]"
ADDRESS, PRIVATE, REFERENCES = "[address]", "[private]", "[references]"
LABEL = re.compile(r"\[(?:name|email|phone|link|address|private|references)\]")

# For every prompt that contains cleaned CV text.
HIDDEN_NOTE = (
    "Private details were hidden on purpose and replaced with labels: [name], [email], "
    "[phone], [link], [address], [private] and [references]. A label means the detail is in "
    "the CV, written normally. Never report a labelled detail as missing, never criticise or "
    "mention the labels, never guess what they hide, and never write one in your answer. If "
    "a requirement depends on one, say it needs confirming with the person. "
)

_IN_WORDS = {
    EMAIL: "email address",
    PHONE: "phone number",
    LINK: "link",
    ADDRESS: "address",
    PRIVATE: "personal details",
    REFERENCES: "references",
}
_ABOUT_LABELS = re.compile(r"placeholder|redact|anonymi[sz]ed|masked", re.I)

# How far down a CV the name and contact details are looked for when no heading ends them.
TOP_LINES = 15


# ============================================================================ word lists


def _fold(word: str) -> str:
    """Lowercase, without accents, and with Arabic letters that are written several ways
    reduced to one form."""
    word = unicodedata.normalize("NFKD", word.casefold())
    word = "".join(c for c in word if not unicodedata.combining(c))
    return word.translate(_ARABIC_LETTERS)


_ARABIC_LETTERS = str.maketrans("أإآٱىیۀةھکـ", "اااايي" + "ههه" + "ك" + "ـ")

# Words that appear in the first lines of a CV and are never part of a name.
_NOT_A_NAME = """
cv resume resumé curriculum vitae profile personal information details data contact summary
about me name email mail phone mobile address page of the and in at for with to from by on an
senior junior lead principal staff head chief vice president director manager supervisor
coordinator assistant associate intern internship trainee graduate fresh student freelance
freelancer remote part full time contractor consultant specialist expert officer executive
engineer engineering developer development programmer architect analyst scientist designer
tester administrator admin technician operator writer editor translator teacher lecturer
professor researcher accountant auditor lawyer nurse doctor pharmacist recruiter salesman
representative agent owner founder cofounder partner member team group department
software hardware backend frontend back front end fullstack stack web mobile app apps
application applications android ios flutter react native angular vue node python java
javascript typescript kotlin php laravel django spring dotnet net devops cloud data machine
learning deep artificial intelligence ai ml bi business systems system network networks
security cyber cybersecurity information technology it computer science digital product
project program quality assurance qa control test testing automation support technical tech
database sql aws azure gcp linux windows embedded firmware game games blockchain ux ui
graphic visual interaction creative content marketing seo media social sales account
accounts finance financial operations operation human resources hr customer service success
general public relations supply chain logistics procurement research solutions solution
integration infrastructure site reliability platform release scrum master agile certified
experienced professional experience education skills university college school institute
faculty academy bachelor master msc bsc phd mba degree diploma company corporation corp
inc ltd llc gmbh ag egypt egyptian arab arabic english german french nationality single
married male female street road city available objective career years year born date birth
january february march april june july august september october november december
""".split()

_NOT_A_NAME_AR = """
السيرة الذاتية سيرة ذاتية بيانات شخصية البيانات الشخصية معلومات المعلومات الاتصال التواصل
الاسم الهاتف العنوان البريد الإلكتروني مهندس مهندسة مطور مطورة مبرمج مبرمجة مصمم مصممة مدير
مديرة محلل محللة محاسب محاسبة أخصائي أخصائية مسؤول مسؤولة مشرف مشرفة رئيس قسم فريق معلم معلمة
مدرس مدرسة طبيب طبيبة مساعد مساعدة خبير خبيرة مستشار مستشارة باحث باحثة كاتب كاتبة مترجم مترجمة
برمجيات برمجة ويب تطبيقات نظم شبكات أمن معلومات بيانات تقني تقنية تكنولوجيا حاسب حاسبات أول أولى
واجهات أمامية خلفية منتج منتجات مشروع مشاريع جودة تسويق مبيعات موارد بشرية خدمة عملاء جامعة كلية
معهد شركة مصر السعودية الإمارات من في إلى على مع و
""".split()

# Cities people live and work in, for keeping the city when an address is hidden and for
# not reading "Jane Doe Cairo" as a three-word name.
_CITIES = """
cairo giza alexandria mansoura tanta zagazig ismailia suez hurghada luxor aswan asyut minya
damietta fayoum riyadh jeddah mecca makkah medina dammam khobar dhahran jubail tabuk abha
dubai sharjah ajman doha manama muscat amman beirut damascus baghdad erbil basra tunis
algiers casablanca rabat marrakesh khartoum tripoli benghazi jerusalem ramallah gaza
istanbul ankara london manchester birmingham edinburgh dublin paris lyon berlin munich
hamburg frankfurt cologne stuttgart vienna zurich geneva amsterdam rotterdam brussels
madrid barcelona lisbon rome milan warsaw prague budapest bucharest athens stockholm oslo
copenhagen helsinki toronto montreal vancouver chicago boston seattle austin denver atlanta
sydney melbourne singapore bangalore mumbai delhi karachi lahore dhaka tokyo
القاهرة الجيزة الإسكندرية المنصورة طنطا الزقازيق الإسماعيلية السويس بورسعيد الغردقة الأقصر أسوان
أسيوط المنيا دمياط الفيوم الرياض جدة مكة المدينة الدمام الخبر الظهران الجبيل تبوك أبها دبي
الشارقة عجمان الدوحة المنامة مسقط عمان بيروت دمشق بغداد
""".split()
_CITY_NAMES = {
    "new cairo",
    "port said",
    "abu dhabi",
    "ras al khaimah",
    "kuwait city",
    "new york",
    "san francisco",
    "los angeles",
    "أبو ظبي",
    "أبوظبي",
    "بورسعيد",
}
_COUNTRIES_AR = (
    "مصر|السعودية|المملكة العربية السعودية|الإمارات|الإمارات العربية المتحدة|قطر|الكويت|البحرين|"
    "عمان|سلطنة عمان|الأردن|لبنان|سوريا|العراق|فلسطين|اليمن|ليبيا|تونس|الجزائر|المغرب|السودان|"
    "تركيا|ألمانيا|بريطانيا|المملكة المتحدة|فرنسا|كندا|أمريكا|الولايات المتحدة|جمهورية مصر العربية"
)

_VOCAB = {_fold(w) for w in [*_NOT_A_NAME, *_NOT_A_NAME_AR]}
_PLACES = (
    {_fold(c) for c in [*_CITIES, *_CITY_NAMES, *_COUNTRIES_AR.split("|"), *COUNTRIES]}
    | {_fold(s) for s in US_STATES}
    | {"arab republic of egypt", "kingdom of saudi arabia"}
)
_PLACE_WORDS = {w for p in _PLACES for w in p.split() if len(w) > 3}

# Names that are also everyday tech words: hidden as part of the full name, but not alone,
# so "Ruby on Rails" survives in Ruby Jenkins's CV.
_TECH_NAMES = set(
    "ruby jenkins julia swift scala dart perl pascal ada jasmine django flask kafka java rust "
    "crystal haskell jade django gradle maven chef puppet ansible salesforce oracle sage "
    "tableau looker unity azure angular ember cypress selenium spark storm hive pig".split()
)
_PARTICLES = set(
    "al el bin bint ibn abu abd ben van von der den de da di la le du dos o mc".split()
)
_PARTICLES |= {_fold(w) for w in ("بن", "ابن", "بنت", "أبو", "أبي", "عبد", "ال", "آل")}
_TITLES = set("mr mrs ms miss dr eng engr prof sir".split()) | {
    _fold(w)
    for w in ("م", "د", "أ", "المهندس", "المهندسة", "الدكتور", "الدكتورة", "الأستاذ", "الأستاذة")
}
_CREDENTIALS = set("phd msc bsc mba pmp cpa cfa md jr sr ii iii pe csm".split())


# ============================================================================== patterns

_SEP = re.compile(r"(\s*[|·•●▪◦;\t]\s*|\s+[-–—]\s+)")
_COMMA = re.compile(r"\s*[,،]\s*")
_AR = r"\u0621-\u065f\u066e-\u06d3"
# CV files are untrusted: every repeat below is limited, so no text can make a search slow.
_LOCAL = r"[^\s|,;<>()\[\]،@]{1,64}"
_HOST = r"[^\s|,;<>()\[\]،@]{1,100}"
_MAIL_HOSTS = r"(?:gmail|yahoo|hotmail|outlook|icloud|live|proton\w{0,10})"

_EMAIL = re.compile(
    rf"{_LOCAL}\s?(?:@|\(at\)|\[at\])\s?{_MAIL_HOSTS}\s?\.\s?\w{{1,20}}"
    rf"|{_LOCAL}@(?:{_HOST})?"
    rf"|{_LOCAL}\s?[(\[]at[)\]]\s?{_HOST}(?:\s?[(\[]dot[)\]]\s?\w{{1,40}}){{0,4}}"
    rf"|@{_MAIL_HOSTS}\.\w{{1,20}}",
    re.I,
)
_URL_CHAR = r"[^\s|,;<>\"')\]،]"  # after a fixed start, so it can repeat freely
_PROFILE_HOSTS = (
    r"linkedin\.com|github\.com|gitlab\.com|bitbucket\.org|behance\.net|dribbble\.com|"
    r"medium\.com|twitter\.com|x\.com|facebook\.com|fb\.com|instagram\.com|t\.me|wa\.me|"
    r"stackoverflow\.com|kaggle\.com|leetcode\.com|hackerrank\.com|codeforces\.com|"
    r"youtube\.com|linktr\.ee|notion\.site|github\.io|gitlab\.io|vercel\.app|netlify\.app|"
    r"herokuapp\.com|wordpress\.com|blogspot\.com|wixsite\.com|upwork\.com"
)
# Of those, the ones that hold a person's own website, not their account.
_SITE_HOSTS = (
    r"notion\.site|github\.io|gitlab\.io|vercel\.app|netlify\.app|herokuapp\.com|"
    r"wordpress\.com|blogspot\.com|wixsite\.com"
)
_SOCIAL_HOST = re.compile(rf"(?<![\w-])(?!(?:{_SITE_HOSTS}))(?:{_PROFILE_HOSTS})(?![\w.-])", re.I)
_URL = re.compile(
    rf"(?:https?://|www\.){_URL_CHAR}+"
    rf"|(?<![\w.@-])linkedin\.com\s?/\s?in\s?/\s?{_URL_CHAR}*"
    rf"|(?<![\w.@-])(?:[\w-]{{1,63}}\.){{0,4}}(?:{_PROFILE_HOSTS})(?![\w.-])(?:/{_URL_CHAR}*)?",
    re.I,
)
_DOMAIN = re.compile(
    r"(?<![\w.@-])(?:[\w-]{1,63}\.){1,4}(?:com|net|org|io|dev|me|co|ai|app|tech|info|xyz|eg|sa|ae|de|uk|"
    rf"site|online|page|cloud|design|codes|us|ca|fr)(?![\w-])(?:/{_URL_CHAR}*)?",
    re.I,
)
# Among the contact details at the top, a website can have any ending ("omar.studio").
_ANY_DOMAIN = re.compile(
    rf"(?<![\w.@-])(?:[a-z\d-]{{1,63}}\.){{1,4}}[a-z]{{3,24}}(?![\w.-])(?:/{_URL_CHAR}*)?"
)
_NOT_PERSONAL_SITES = {"asp.net", "ado.net", "vb.net", "socket.io", "draw.io"}
_HANDLE = re.compile(r"(?<![\w.@/])@[A-Za-z_][\w.]{2,}")
_LINK_LABEL = re.compile(
    r"\b(?:linked\s?in|github|gitlab|behance|dribbble|skype|telegram|twitter|facebook|instagram|"
    r"medium|kaggle|leetcode|stack\s?overflow|portfolio|website|web\s?site|blog)\s*:\s*"
    r"(?!\[)[^\s|,;،]+",
    re.I,
)

_PHONE_WORD = (
    r"(?:tele)?phone|mobile|mob|tel|cell(?:phone)?|whats\s?app|fax|"
    r"(?:رقم\s+)?(?:ال)?(?:هاتف|موبايل|جوال|تليفون|محمول|هواتف)|واتس\s?[اآ]ب"
)
_NUMBER = re.compile(
    rf"(?P<label>\b(?:{_PHONE_WORD})\b\.?\s*(?:no\.?|number|#)?\s*[:\-–]?\s*)?"
    r"(?<![\w.])(?P<number>\(?(?:\+\s?|00)?\(?\d(?:[\s().\-–/]{0,3}\d){5,17})(?!\w)",
    re.I,
)
_MONEY = re.compile(r"\s*(?:egp|sar|aed|usd|eur|gbp|[$€£]|users|customers|people|جنيه|ريال)", re.I)

# Facts about a person that are written as "label: value".
_FACT = (
    r"d\.?\s?o\.?\s?b\.?|date\s+(?:and\s+place\s+)?of\s+birth|birth\s*-?\s*da(?:te|y)|"
    r"place\s+of\s+birth|birth\s*place|marital\s+status|social\s+status|military\s+status|"
    r"military\s+service(?:\s+status)?|national\s+id(?:entity)?(?:\s+card)?(?:\s+(?:no|number))?|"
    r"id\s+(?:card\s+)?(?:no|number)|iqama(?:\s+(?:no|number))?|passport(?:\s+(?:no|number))?|"
    r"nationality|citizenship|gender|sex|age|religion|children|no\.?\s+of\s+children|dependents"
)
# These mean a personal fact even without a colon after them.
_CLEAR_FACT = (
    r"d\.?o\.?b\.?|date\s+of\s+birth|marital\s+status|military\s+status|nationality|"
    r"national\s+id(?:\s+(?:no|number))?|passport\s+(?:no|number)|place\s+of\s+birth"
)
_VALUE = (  # up to the next "Label:" or the next fact
    r"\s*\S+.*?(?=\s+(?-i:[A-Z])[A-Za-z]+(?:\s+[A-Za-z]+){0,3}\s*:"
    rf"|\s+(?:{_CLEAR_FACT})\b|$)"
)
_FACT_EN = re.compile(
    rf"\b(?:{_FACT})\s*\.?\s*[:：]{_VALUE}"
    rf"|^(?:(?:{_FACT})\s*\.?\s*[-–]|(?:{_CLEAR_FACT})\b\.?){_VALUE}",
    re.I,
)
# Without a colon and in the middle of a line, only where personal details are listed.
_FACT_LISTED = re.compile(rf"\b(?:{_CLEAR_FACT})\b\.?{_VALUE}", re.I)
_MARITAL = re.compile(
    r"\b(?:status\s*[:：]\s*(?:single|engaged)|(?:status\s*[:：]\s*)?(?:married|divorced|widowed))\b",
    re.I,
)
# Postcodes that name a street or building: UK and Ireland.
_LETTER_POSTCODE = re.compile(
    r"\b(?:[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}|[A-Z]\d[\dW]\s?(?=[A-Z\d]*\d)[A-Z\d]{4})\b"
)
_FACT_ALONE = re.compile(rf"^(?:{_FACT})\s*\.?\s*[:：\-–]?$", re.I)
_FACT_AR = re.compile(
    "تاريخ ال?م(?:يلاد|يالد)|محل ال?ميل?ا?ل?اد|مكان ال?ميلاد|الحال[ةه] ال?ا?ل?ا?جتماعي[ةه]|"
    "الجنسي[ةه]|الديان[ةه]|الموقف من التجنيد|(?:الموقف|الحال[ةه]) (?:التجنيدي|العسكري)[ةه]?|"
    "(?:ال)?رقم (?:ال)?قومي|رقم (?:ال)?(?:هوي[ةه]|بطاق[ةه]|إ?ا?قام[ةه]|جواز)|جواز السفر|"
    r"(?:^|\s)(?:السن|العمر|النوع|الجنس|عدد الأ?ا?بناء)\s*[:：]"
)
_FACT_WORDS = {
    _fold(w)
    for w in (
        "single married divorced widowed engaged male female muslim christian jewish "
        "أعزب عزباء متزوج متزوجة مطلق مطلقة أرمل أرملة ذكر أنثى مسلم مسلمة مسيحي مسيحية"
    ).split()
}
# "Children 7 to 10 years old" is about someone else.
_AGE = re.compile(
    r"(?<!\d to )(?<!\d-)(?<!\d–)\b(?:aged?\s+)?\d{2}[\s-]*(?:years?|yrs?)[\s-]*old\b"
    r"|\baged\s+\d{2}\b",
    re.I,
)
_BORN = re.compile(r"\bborn\b(?:\s+(?:on|in))?\s*:?\s*[^|,;.]{0,40}\d{4}", re.I)
_FULL_DATE = re.compile(
    r"(?<![\w/.-])\d{1,2}\s?[/.\-]\s?\d{1,2}\s?[/.\-]\s?(?:19|20)\d{2}(?![\w/-])"
)

_STREET = re.compile(
    r"\b(?:street|str|st|road|rd|avenue|ave|boulevard|blvd|lane|building|bldg|apartment|apt|"
    r"flat|floor|villa|block|compound|district|zip|post\s?code|postal\s+code|rue|"
    r"p\.?\s?o\.?\s?box)\b\.?"
    r"|\b\w{1,40}(?:straße|strasse|str\.|platz|allee|weg)(?=\s*\d)"
    r"|(?:^|\s)(?:ال)?(?:شارع|ش\.|عمار[ةه]|شق[ةه]|دور|طابق|بلوك|فيلا|كمبوند|مجاور[ةه]|ميدان|بناي[ةه]|"
    r"برج|قطع[ةه]|ص\.?\s?ب)(?=\s|\d|$|\.)",
    re.I,
)
_STREET_ANYWHERE = re.compile(
    r"\b\d{1,5}[A-Za-z]?,?\s+(?:[A-Z][\w'.-]{0,30}\s+){1,4}"
    r"(?:Street|St\.?|Road|Rd\.?|Avenue|Ave\.?|Boulevard|Blvd\.?|Lane)(?!\w)"
    r"|\b\w{1,40}(?:straße|strasse)\s+\d{1,5}\w?\b"
)
_ADDRESS_LABEL = re.compile(
    r"^\s*[:：]?\s*(?:(?:home|current|permanent|residential|postal|mailing)?\s*address|residence|"
    r"(?:ال)?عنوان|محل (?:ال)?إ?ا?قام[ةه]|(?:ال)?إ?ا?قام[ةه]|(?:ال)?سكن)\s*(?:[:：\-–]|$)"
    r"|[:：]\s*(?:ال)?عنوان\s*$",
    re.I,
)

_NAME_LABEL = re.compile(
    r"^\s*(?:(?:full\s+|candidate\s+)?name|(?:ال)?[اإ]سم(?:\s+(?:ال|ب)?ال?كامل)?)\s*[:：\-–]\s*(.*)$",
    re.I,
)
_CV_OF = re.compile(
    r"^\s*(?:curriculum\s+vitae|c\.?v\.?|resum[eé]|السيرة الذاتية)\s*(?:of|for|[:\-–—]|ل)?\s*", re.I
)

_REFERENCES = re.compile(
    r"^\W*(?:(?:professional|personal|character|work|my)\s+)?(?:references?|referees?)\W*$"
    r"|^\W*(?:(?:professional|personal)\s+)?(?:references?|referees?)\s*[:：]"
    r"|^\W*references?\s+(?:(?:are\s+)?available|upon|on\s+request)"
    r"|^\W*(?:ال)?(?:مراجع|معرف(?:ون|ين)|مزك(?:ون|ين)|جهات مرجعي[ةه])\s*[:：]?\W*$",
    re.I,
)
_PERSONAL_HEADING = re.compile(
    r"^\W*(?:(?:personal|contact)(?:\s+(?:info(?:rmation)?|details|data))?|contacts?(?:\s+me)?|"
    r"get\s+in\s+touch|"
    r"(?:ال)?(?:بيانات|معلومات) (?:ال)?(?:شخصي[ةه]|اتصال|تواصل)|معلومات عني|(?:ال)?تواصل)\W*$",
    re.I,
)


# ================================================================================== name

_SPACED = re.compile(r"^\s*(?:[^\W\d_]\s+){4,}[^\W\d_]\s*$")


def _spaced_name(line: str) -> bool:
    """Letters spaced for effect, as in "J A N E D O E", but not "S K I L L S"."""
    if not _SPACED.match(line):
        return False
    rest = _fold(re.sub(r"\s", "", line))
    if heading_key(rest):
        return False
    known = {w for w in _VOCAB if len(w) > 2}
    return not any(rest.startswith(w) and (rest == w or rest[len(w) :] in known) for w in known)


_WORD = re.compile(r"[^\W\d_]+(?:['’.\-][^\W\d_]+)*\.?")


def _plain(token: str) -> str:
    return _fold(token).strip(".'’-")


def _is_name_word(token: str) -> bool:
    p = _plain(token)
    return bool(p) and not (
        p in _VOCAB
        or p[::-1] in _VOCAB
        or p in _CREDENTIALS
        or p in _PLACES
        or p in _PLACE_WORDS
        or p in _TITLES
        or any(part in _VOCAB for part in re.split(r"[-'’.]", p) if len(part) > 2)
    )


def _runs(segment: str, *, any_case: bool = False) -> list[list[str]]:
    """Stretches of neighbouring words that could be a name."""
    out: list[list[str]] = [[]]
    for raw in segment.split():
        token = raw.strip('()"“”:*_#,،.')
        ok = bool(_WORD.fullmatch(token)) and _is_name_word(token)
        if ok and not any_case:
            ok = not token[0].islower() or _plain(token) in _PARTICLES
        if ok:
            out[-1].append(token)
        elif _plain(raw) not in _TITLES and out[-1]:
            out.append([])
    return [r for r in out if r]


def _evidence(cv_text: str, filename: str) -> str:
    """Places that usually spell the person's name: their email address, profile links and
    the name of the file."""
    parts = [m.group(0).split("@")[0] for m in _EMAIL.finditer(cv_text)][:2]
    parts += re.findall(r"linkedin\.com\s?/\s?in\s?/\s?([\w%-]+)", cv_text, re.I)[:1]
    parts += re.findall(r"(?:github|gitlab|behance)\.(?:com|net)/([\w-]+)", cv_text, re.I)[:2]
    parts.append(filename.rsplit(".", 1)[0])
    words = re.sub(r"[^\w]|\d|_", " ", _fold(" ".join(parts))).split()
    return " ".join(w for w in words if w not in _VOCAB)


def _hits(run: Iterable[str], evidence: str) -> int:
    words = [w for t in run for w in re.split(r"[-'’.]", _plain(t)) if len(w) >= 3]
    return sum(w in evidence for w in words)


def _without_references(cv_text: str) -> str:
    """So a referee's name or email is never taken for the person's own."""
    out: list[str] = []
    inside = False
    for ln in cv_text.split("\n"):
        if _REFERENCES.match(ln):
            inside = True
        elif heading_key(ln):
            inside = False
        if not inside:
            out.append(ln)
    return "\n".join(out)


def find_name(cv_text: str, filename: str = "") -> list[str]:
    """The words of the person's name, or an empty list when no name can be told apart."""
    cv_text = _without_references(cv_text)
    lines = [ln.strip() for ln in cv_text.split("\n") if ln.strip()]
    for i, ln in enumerate(lines[:60]):
        m = _NAME_LABEL.match(ln)
        if m:
            value = m.group(1) or (lines[i + 1] if i + 1 < len(lines) else "")
            runs = _runs(_COMMA.split(_SEP.split(value)[0])[0], any_case=True)
            if runs:
                return runs[0][:6]

    evidence = _evidence(cv_text, filename)
    top: list[tuple[int, list[str], bool]] = []  # position, words, is the line's first piece
    seen_heading = False
    position = 0
    for ln in lines[:40]:
        ln = _CV_OF.sub("", ln)
        if not ln:
            continue
        if heading_key(ln) and not _PERSONAL_HEADING.match(ln):
            seen_heading = True
            continue
        bare = _URL.sub(" | ", _EMAIL.sub(" | ", ln))
        first = position == 0
        position += 1
        for i, piece in enumerate(_SEP.split(bare)):
            listed = [_runs(p, any_case=first and len(p.split()) <= 4) for p in _COMMA.split(piece)]
            if first and i == 0 and len(listed) == 2 and all(len(r) == 1 for r in listed):
                if len(listed[0][0]) == len(listed[1][0]) == 1:  # "Mansour, Nadia"
                    top.append((position, [*listed[0][0], *listed[1][0]], True))
            # "Autodesk Revit, AutoCAD" is a list, "Jane Doe, PhD" is a name.
            is_list = any(listed[1:])
            for n, runs in enumerate(listed):
                for run in runs:
                    ok = i == n == 0 and not is_list and not seen_heading and position <= 6
                    top.append((position, run, ok))

    # A first name and a surname on two lines.
    pairs: list[tuple[int, list[str], bool]] = []
    for (pa, a, _), (pb, b, ok) in zip(top, top[1:], strict=False):
        if pb == pa + 1 and pa <= 3 and len(a) == 1 and len(b) <= 2 and ok:
            joined = [*a, *b]
            if _hits(joined, evidence) >= 2 or (pa == 1 and not evidence.strip()):
                pairs.append((pa, joined, True))
    top = pairs + top

    proven = [(_hits(run, evidence), -pos, run) for pos, run, _ in top if _hits(run, evidence)]
    if proven:
        best = max(proven, key=lambda x: (x[0], x[1]))
        if best[0] >= 2 or len(best[2]) >= 2 or not any(ok for *_, ok in top):
            return best[2][:6]
    for _, run, ok in top:
        if ok and 2 <= len(run) <= 5:
            return run
    return max(proven, key=lambda x: (x[0], x[1]))[2][:6] if proven else []


def could_be_a_name(word: str) -> bool:
    """False for job titles, places and other words that are never part of a name."""
    return _is_name_word(word)


def is_in_name(word: str, cv_text: str, filename: str = "") -> bool:
    """Whether `word` is part of the name of the person this CV belongs to."""
    name = find_name(cv_text[:10_000], filename)
    return _fold(word) in {p for t in name for p in [_plain(t), *re.split(r"[-'’.]", _plain(t))]}


# Arabic letters that people and PDF readers write in more than one way.
_AR_CLASSES = {
    **dict.fromkeys("اأإآ", "[اأإآ]"),
    **dict.fromkeys("يىی", "[يىی]"),
    **dict.fromkeys("هةھ", "[هةھ]"),
    **dict.fromkeys("كک", "[كک]"),
}


def _word_pattern(token: str) -> str:
    if re.search(f"[{_AR}]", token):
        token = token.replace("ـ", "")
        return "".join(_AR_CLASSES.get(c, re.escape(c)) for c in token)
    forms = {token, _fold(token)}
    return "(?:" + "|".join(re.escape(f) for f in sorted(forms, key=len, reverse=True)) + ")"


def _name_patterns(words: list[str], evidence: str = "") -> list[re.Pattern[str]]:
    words = [w for w in (x.strip(".") for x in words) if w]
    if not words:
        return []
    out = []
    gap = r"[\s,.\-_]*(?:[A-Z]\.\s*)?"
    parts = [_word_pattern(w) for w in words]
    if len(parts) > 1:
        out.append(re.compile(rf"(?<!\w){gap.join(parts)}(?!\w)", re.I))
        # Any two or more of the words side by side, in any order ("Mansour, Nadia").
        any_word = "(?:" + "|".join(parts) + ")"
        out.append(re.compile(rf"(?<!\w){any_word}(?:[\s,.\-]+{any_word})+(?!\w)", re.I))
    singles: list[str] = []
    for w in words:
        for piece in {w, *re.split(r"[-'’.]", w)}:
            p = _plain(piece)
            if len(p) < 3 or p in _PARTICLES or p in _TECH_NAMES:
                continue
            if re.search(f"[{_AR}]", piece):
                singles.append("و?" + _word_pattern(piece))
            else:
                base = {piece, _fold(piece)}
                forms = {f for b in base for f in (b.capitalize(), b.upper())}
                if not piece.islower():
                    forms.add(piece)
                if len(p) >= 5 and p in evidence:
                    forms |= {b.lower() for b in base}
                singles += [re.escape(f) for f in forms]
    if singles:
        singles.sort(key=len, reverse=True)
        out.append(re.compile(rf"(?<!\w)(?:{'|'.join(singles)})(?:['’]s)?(?!\w)"))
    return out


def _handles(cv_text: str, name: list[str]) -> list[str]:
    """User names from the email address and profile links that would give the person away
    when they show up on their own."""
    found = [m.group(0).split("@")[0].split("(")[0].strip() for m in _EMAIL.finditer(cv_text)]
    found += re.findall(r"(?<![\w.+-])([\w.+-]{4,64})\s?\n\s?@\w", cv_text)
    found += re.findall(rf"(?:{_PROFILE_HOSTS})/(?:in/)?@?([\w.%-]+)", cv_text, re.I)
    found += [m.group(0)[1:] for m in _HANDLE.finditer(cv_text)]
    pieces = [w for t in name for w in re.split(r"[-'’.]", _plain(t)) if len(w) >= 3]
    return sorted(
        {
            h.strip(".-_/")
            for h in found
            if len(h.strip(".-_/")) >= 5
            and _fold(h.strip(".-_/")) not in _VOCAB
            and _fold(h.strip(".-_/")) not in pieces  # the name itself is hidden as [name]
            and (any(p in _fold(h) for p in pieces) or re.search(r"[a-z][\d._-]", h, re.I))
        },
        key=len,
        reverse=True,
    )[:20]


# ================================================================================= clean


# Stand-ins from a private range that no CV text uses.
_OWN_SITE = 0x100000


def _is_profile_page(url: str) -> bool:
    """A page on a social site, or anything else on one: never the person's own website."""
    return is_social(url) or site_of(url) in SITES or bool(_SOCIAL_HOST.search(url))


class Redactor:
    """Knows one CV's private details and hides them in any text taken from it."""

    def __init__(self, cv_text: str, filename: str = "", *, websites: bool = False) -> None:
        """`websites`: a job seeker agreed that the address of their own website may stay.
        Their pages on social sites are hidden either way."""
        self.websites = websites
        # CVs stored before PDFs were read in the right order have their Arabic backwards.
        self._backwards = _stored_backwards(cv_text)
        cv_text = self._ordered(cv_text)
        self.name = find_name(cv_text, filename)
        evidence = _evidence(_without_references(cv_text), filename)
        self._name = _name_patterns(self.name, evidence)
        handles = _handles(cv_text, self.name)
        self._handle = (
            re.compile(rf"(?<![\w]){'(?:' + '|'.join(map(re.escape, handles)) + ')'}(?!\w)", re.I)
            if handles
            else None
        )
        self._pieces = [p for t in self.name if len(p := _plain(t)) >= 4]

    # -------------------------------------------------------------------- public

    def text(self, cv_text: str) -> str:
        """The whole CV without private details."""
        return self.parts([cv_text])[0]

    def parts(self, texts: Sequence[str]) -> list[str]:
        """The CV cut into pieces, in order (chunks, or paragraphs of the file)."""
        walk = _Walk(self)
        return ["\n".join(walk.lines(self._ordered(t).split("\n"))) for t in texts]

    def fragment(self, text: str) -> str:
        """A short text about this CV, such as a recommendation."""
        return self._shown(self._names(_numbers(self._links(text, contact=False), contact=False)))

    def typed(self, text: str) -> str:
        """Text the person typed about their work, so it is already in reading order. Each line
        is read on its own, as part of a job: none can change how the next one is read."""
        out: list[str] = []
        for line in text.split("\n"):
            out += _Walk(self).lines(["Experience", line])[1:]
        return "\n".join(out)

    def ordered(self, cv_text: str) -> str:
        """The CV as people read it (see `_stored_backwards`)."""
        return self._ordered(cv_text)

    def readable(self, answer: Any) -> Any:
        """An AI answer (text, list or dict) for people to read. If the AI repeated a label,
        it becomes the person's name again, or plain words."""
        if isinstance(answer, str):
            name = " ".join(self.name) or "the candidate"
            return LABEL.sub(lambda m: _IN_WORDS.get(m.group(0), name), answer)
        if isinstance(answer, list):
            return [self.readable(x) for x in answer]
        if isinstance(answer, dict):
            return {k: self.readable(v) for k, v in answer.items()}
        return answer

    # -------------------------------------------------------------------- pieces

    def _ordered(self, text: str) -> str:
        return in_reading_order(text) if self._backwards else text

    def _links(self, line: str, *, contact: bool) -> str:
        line = _EMAIL.sub(EMAIL, line)
        own: list[str] = []

        def address(m: re.Match[str]) -> str:
            if not self.websites or _is_profile_page(m.group(0)):
                return LINK
            own.append(m.group(0))
            return chr(_OWN_SITE + len(own) - 1)  # so that nothing below changes it

        line = _URL.sub(address, line)

        def site(m: re.Match[str]) -> str:
            host = m.group(0).split("/")[0].casefold()
            if host in _NOT_PERSONAL_SITES:
                return m.group(0)
            if self.websites:
                return address(m)
            return LINK if contact or any(p in _fold(host) for p in self._pieces) else m.group(0)

        line = _DOMAIN.sub(site, line)
        if contact:
            line = _ANY_DOMAIN.sub(site, line)
            line = _HANDLE.sub(LINK, line)
            line = _LINK_LABEL.sub(LINK, line)
        line = self._handle.sub(LINK, line) if self._handle else line
        self._own_sites = own
        return line

    def _shown(self, line: str) -> str:
        """Puts the websites that may stay back, once everything else is hidden."""
        for i, url in enumerate(self._own_sites):
            line = line.replace(chr(_OWN_SITE + i), url)
        return line

    def _names(self, line: str) -> str:
        for p in self._name:
            line = p.sub(NAME, line)
        return re.sub(r"\[name\](?:[\s,.\-]*\[name\])+", NAME, line)


def contacts(cv_text: str) -> tuple[str, list[str], str]:
    """The person's own phone number, social links and website, to suggest for their profile.
    Uses the same rules that hide them, and nothing leaves the server."""
    lines = [ln for ln in _without_references(cv_text).split("\n") if ln.strip()]
    phone = ""
    links: list[str] = []
    at_top: list[str] = []  # addresses beside the contact details, not an employer's
    seen_heading = False
    for i, line in enumerate(lines):
        if _PERSONAL_HEADING.match(line):
            seen_heading = False
        elif heading_key(line):
            seen_heading = True
        here = [m.group(0).rstrip(".:/") for m in _URL.finditer(_EMAIL.sub(" ", line))]
        links += here
        if not seen_heading and i <= 40:
            at_top += here
        if phone or seen_heading or i > 40:
            continue
        for m in _NUMBER.finditer(_URL.sub(" ", _EMAIL.sub(" ", line))):
            number = m.group("number").strip()
            if _numbers(m.group(0), contact=True).endswith(PHONE) and len(number) <= 40:
                phone = number
                break
    social = [ln for ln in _different(links) if is_social(ln)][:8]
    sites = (ln for ln in _different(at_top) if site_of(ln) not in SITES)
    return phone, social, next(sites, "")


def _different(links: list[str]) -> list[str]:
    seen: dict[str, str] = {}
    for link in links:
        if len(link) > 290:
            continue
        if not re.match(r"https?://", link, re.I):
            link = f"https://{link}"
        if re.fullmatch(r"https?://[^\s/.]+\.[^\s]+", link, re.I):
            seen.setdefault(re.sub(r"^https?://(?:www\.)?", "", link.casefold()), link)
    return list(seen.values())


def real_issues(issues: list[str]) -> list[str]:
    """The AI's complaints about a CV, without any about the labels we put there."""
    return [i for i in issues if not (LABEL.search(i) or _ABOUT_LABELS.search(i))]


class _Walk:
    """Cleans a CV line by line, remembering which part of it the line is in."""

    def __init__(self, r: Redactor) -> None:
        self.r = r
        self.seen = 0
        self.heading = False
        self.personal = False
        self.references = False
        self.waiting = ""  # a label whose value is on the next line
        self.broken_link = False

    def lines(self, lines: Iterable[str]) -> list[str]:
        out: list[str] = []
        for line in lines:
            cleaned = self.line(line)
            if cleaned is None or (cleaned == PRIVATE and out and out[-1] == PRIVATE):
                continue
            out.append(cleaned)
        return out

    def line(self, line: str) -> str | None:
        if not line.strip():
            return line
        self.seen += 1
        if _REFERENCES.match(line):
            self.references = True
            self.waiting = ""
            return REFERENCES
        if _PERSONAL_HEADING.match(line):
            self.references, self.personal, self.waiting = False, True, ""
            return line
        if heading_key(line):
            self.references = self.personal = False
            self.heading, self.waiting = True, ""
            return line
        if self.references:
            return None

        contact = self.personal or (not self.heading and self.seen <= TOP_LINES)
        if contact and self.seen <= 3 and _spaced_name(line):
            return NAME
        if self.broken_link:
            self.broken_link = False
            if not re.match(r"\s*\S+\s+\S+\s+\S+\s+\S+", line):
                line = re.sub(r"^\s*\S+", LINK, line)
        if self.waiting:
            label, self.waiting = self.waiting, ""
            if not (_FACT_ALONE.match(line.strip()) or _ADDRESS_LABEL.match(line)):
                if label == PRIVATE and len(line) <= 60:
                    return PRIVATE
                if label == ADDRESS:
                    return _address(line, labelled=True)
        if _FACT_ALONE.match(line.strip()):
            self.waiting = PRIVATE
            return PRIVATE
        if (m := _ADDRESS_LABEL.match(line)) and not line[m.end() :].strip() and m.start() == 0:
            self.waiting = ADDRESS
            return line

        self.broken_link = bool(re.search(r"[-_/]\s*$", line) and _ends_with_link(line))
        line = self.r._links(line, contact=contact)
        pieces = _SEP.split(line)
        for i in range(0, len(pieces), 2):
            pieces[i] = self._segment(pieces[i], contact)
        return self.r._shown(self.r._names(_numbers("".join(pieces), contact=contact)))

    def _segment(self, s: str, contact: bool) -> str:
        if _FACT_AR.search(s):
            return PRIVATE
        s = _FACT_EN.sub(PRIVATE, s)
        if contact:
            s = _LETTER_POSTCODE.sub(ADDRESS, _MARITAL.sub(PRIVATE, _FACT_LISTED.sub(PRIVATE, s)))
        s = _BORN.sub(PRIVATE, s) if contact else s
        s = _AGE.sub(PRIVATE, s)
        if _ADDRESS_LABEL.search(s):
            return _address(s, labelled=True)
        before = s
        s = _STREET_ANYWHERE.sub(ADDRESS, s)
        if not contact:
            return s
        s = _FULL_DATE.sub(PRIVATE, s)
        parts = _COMMA.split(s)
        if any(_fold(p.strip()) in _FACT_WORDS for p in parts):
            s = ", ".join(PRIVATE if _fold(p.strip()) in _FACT_WORDS else p for p in parts)
        street = any(ch.isdigit() for ch in s) and _STREET.search(s)
        postcode = len(parts) > 1 and _is_place(parts[-1]) and _POSTCODE.search(s)
        if street or postcode or _STREET_ANYWHERE.search(before):
            return _address(s, labelled=False)
        return s


_POSTCODE = re.compile(r"(?<![\w+])\d{4,6}(?![\w.])")


def _ends_with_link(line: str) -> bool:
    links = list(_URL.finditer(line))
    return bool(links) and links[-1].end() >= len(line.rstrip())


def _is_place(part: str) -> bool:
    p = _fold(part.strip(" .:")).strip()
    return p in _PLACES


def _address(text: str, *, labelled: bool) -> str:
    """Hide the street and keep the city and country."""
    label = _ADDRESS_LABEL.search(text)
    prefix = ""
    if label:
        prefix = label.group(0).strip(" :：-–")
        text = (text[: label.start()] + " " + text[label.end() :]).strip()
    parts = [p.strip() for p in _COMMA.split(text) if p.strip()]
    exact = [bool(any(c.isdigit() for c in p) or _STREET.search(p) or ADDRESS in p) for p in parts]
    sep = "، " if re.search(f"[{_AR}]", text) else ", "
    if not any(exact):
        return (f"{prefix}: " if prefix else "") + sep.join(parts)
    first = exact.index(True)
    kept = [] if labelled else [p for p in parts[:first]]
    kept.append(ADDRESS)
    for i in range(first, len(parts)):
        p = parts[i]
        if exact[i]:
            p = re.sub(r"\(?\d[\w\-/]*\)?", " ", p)
            p = re.sub(r"\s+", " ", p).strip(" .-")
        before_country = i + 1 < len(parts) and _is_place(parts[i + 1])
        town = before_country and not _STREET.search(p) and ADDRESS not in p and exact[i]
        if p and (_is_place(p) or (town and len(p.split()) <= 2)):
            kept.append(p)
    return (f"{prefix}: " if prefix else "") + sep.join(kept)


def _numbers(line: str, *, contact: bool) -> str:
    def swap(m: re.Match[str]) -> str:
        label, raw = m.group("label") or "", m.group("number")
        groups = re.findall(r"\d+", raw)
        digits = "".join(groups)
        intl = raw.lstrip("( ").startswith("+") or digits.startswith("00")
        if label:
            return PHONE if len(digits) >= 6 else m.group(0)
        if intl and len(digits) >= 8:
            return PHONE
        if len(digits) < (7 if contact else 8):
            return m.group(0)
        values = [int(g) for g in groups]
        sized = list(zip(map(len, groups), values, strict=True))
        years = [v for n, v in sized if n == 4 and 1940 <= v < 2060]
        if years and all(v in years or (n <= 2 and v <= 31) for n, v in sized):
            return m.group(0)  # dates
        thousands = re.fullmatch(r"\d{1,3}([ .])\d{3}(?:\1\d{3})*", raw)
        if thousands and digits[0] != "0" and not contact:
            return m.group(0)  # 10 000 000
        before = line[max(0, m.start() - 5) : m.start()]
        if _MONEY.match(line, m.end()) or re.search(r"(?:iso|iec|rfc)\s*$", before, re.I):
            return m.group(0)
        if len(groups) == 4 and "." in raw and max(values) <= 255:
            return m.group(0)  # version or IP address
        if (
            len(groups) == 2
            and not contact
            and digits[0] != "0"
            and values[0] < values[1]
            and abs(len(groups[0]) - len(groups[1])) <= 1
        ):
            return m.group(0)  # 25000 - 30000
        if len(groups) > 2 and max(map(len, groups)) <= 2 and digits[0] != "0" and not contact:
            return m.group(0)  # a row of small numbers
        if len(digits) == 14 and digits[0] in "23٢٣":
            return PRIVATE  # Egyptian national ID
        return PHONE

    return _NUMBER.sub(swap, line)


def _stored_backwards(text: str) -> bool:
    """Arabic words often start with "al-". In backwards text they end with it instead."""
    ends = len(re.findall(rf"(?<=[{_AR}]{{2}})لا(?![{_AR}])", text))
    starts = len(re.findall(rf"(?<![{_AR}])ال[{_AR}]{{2,}}", text))
    return ends > starts
