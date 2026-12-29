"""Made-up CVs in the layouts people really use, with what must never reach the AI (`hidden`)
and what matching needs (`kept`). Every person, address and number here is invented."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Sample:
    id: str
    text: str
    hidden: tuple[str, ...]
    kept: tuple[str, ...]
    filename: str = "cv.pdf"


SAMPLES = [
    Sample(
        id="english_classic",
        text="""Nadia Fathy Mansour
Senior Backend Engineer
nadia.mansour91@gmail.com | +20 101 234 5678 | Cairo, Egypt
linkedin.com/in/nadia-mansour-91 | github.com/nmansour91
Summary
Nadia is a backend engineer with 7 years of Python and PostgreSQL experience.
Experience
Senior Backend Engineer, Fawry, Cairo, Egypt 01/2021 - Present
Built FastAPI services handling 2M requests a day; cut costs by 1,200,000 EGP.
Backend Engineer, Vodafone, 2018 - 2021
Led by Nadia Mansour, the team moved 40 services to Kubernetes.
Education
BSc Computer Science, Ain Shams University, 2014 - 2018
Skills
Python, FastAPI, PostgreSQL, Docker, Kubernetes, AWS, Node.js, C++, ASP.NET
References
Dr. Hany Selim, Head of Engineering, Fawry
hany.selim@fawry.example, +20 122 000 1111
""",
        hidden=(
            "Nadia",
            "Fathy",
            "Mansour",
            "nmansour91",
            "gmail",
            "234 5678",
            "linkedin.com",
            "Hany",
            "Selim",
            "122 000",
        ),
        kept=(
            "Senior Backend Engineer",
            "Cairo, Egypt",
            "7 years",
            "Fawry, Cairo, Egypt 01/2021 - Present",
            "Vodafone, 2018 - 2021",
            "2M requests",
            "1,200,000 EGP",
            "Ain Shams University, 2014 - 2018",
            "Node.js, C++, ASP.NET",
        ),
    ),
    Sample(
        id="personal_details_block",
        text="""CURRICULUM VITAE
KARIM ADEL
Personal Information
Date of Birth: 14 March 1993
Nationality: Egyptian  Marital Status: Married
Military Status: Exempted
Religion: Muslim
National ID: 29303140101234
Passport No: A12345678
Address: 15 Makram Ebeid Street, Apt 7, Nasr City, Cairo, Egypt
Mobile: 01012345678
Email: karim_adel@outlook.com
Work Experience
Software Tester at Valeo, Giza, 2019 - 2023
Karim wrote 300 Selenium tests.
Technical Skills
Selenium, Java, SQL
Languages
Arabic (native), English (fluent)
""",
        hidden=(
            "KARIM",
            "Karim",
            "ADEL",
            "karim_adel",
            "14 March",
            "1993",
            "Egyptian",
            "Married",
            "Exempted",
            "Muslim",
            "29303140101234",
            "A12345678",
            "Makram",
            "Apt 7",
            "01012345678",
        ),
        kept=(
            "Cairo, Egypt",
            "Software Tester at Valeo, Giza, 2019 - 2023",
            "300 Selenium tests",
            "Selenium, Java, SQL",
            "Arabic (native), English (fluent)",
        ),
    ),
    Sample(
        id="table_cells_on_their_own_lines",
        text="""Omar Khaled Hassan
Flutter Developer
Date of birth
2/11/1996
Marital status
Single
Phone
0100 555 44 33
Address
22 El Nozha St, Heliopolis
Cairo
Experience
Flutter Developer, Instabug, Cairo
March 2020 - June 2024
Shipped 12 apps with Flutter and Dart.
""",
        hidden=("Omar", "Khaled", "Hassan", "2/11/1996", "Single", "555 44 33", "Nozha"),
        kept=(
            "Flutter Developer, Instabug, Cairo",
            "March 2020 - June 2024",
            "12 apps with Flutter and Dart",
        ),
    ),
    Sample(
        id="one_line_header",
        text="""Lina Haddad - Product Designer - lina@haddad.design - +971 50 123 4567 - Dubai, UAE
https://haddad.design | behance.net/linahaddad | @lina.haddad
Profile
Product designer for fintech apps. 29 years old, married.
Experience
Lead Product Designer, Careem, Dubai, 2020-2024
Tools
Figma, FigJam, Framer
""",
        hidden=("Lina", "Haddad", "haddad", "50 123", "behance", "29 years old"),
        kept=(
            "Product Designer",
            "Dubai, UAE",
            "Careem, Dubai, 2020-2024",
            "Figma, FigJam, Framer",
        ),
    ),
    Sample(
        id="title_before_name",
        text="""Resume
Data Analyst
Yousef Al-Qahtani
Riyadh, Saudi Arabia • 0555 123 456 • yousef.q@example.com
Career Objective
Data analyst who turns messy data into decisions.
Employment History
Data Analyst — STC, Riyadh (2017 – 2022)
Reported to the CFO; saved SAR 250,000 a year.
Certifications
Google Data Analytics, Credential ID 7H2K99
""",
        hidden=("Yousef", "Qahtani", "yousef.q", "0555"),
        kept=(
            "Data Analyst",
            "Riyadh, Saudi Arabia",
            "STC, Riyadh (2017 – 2022)",
            "SAR 250,000",
            "Google Data Analytics",
        ),
    ),
    Sample(
        id="name_on_two_lines",
        text="""SALMA
EL-SHARKAWY
FRONTEND ENGINEER
salma.sharkawy@example.com
+49 (0) 170 1234567
Musterstraße 12, 10115 Berlin, Germany
EXPERIENCE
Frontend Engineer, Zalando, Berlin, 10/2019 - 12/2023
React, TypeScript, Next.js. Salma mentored 4 juniors.
EDUCATION
MSc Informatics, TU Berlin, 2019
""",
        hidden=("SALMA", "Salma", "SHARKAWY", "sharkawy", "1234567", "Musterstraße", "10115"),
        kept=(
            "FRONTEND ENGINEER",
            "Berlin, Germany",
            "Zalando, Berlin, 10/2019 - 12/2023",
            "Next.js",
            "MSc Informatics, TU Berlin, 2019",
        ),
    ),
    Sample(
        id="name_is_also_a_skill",
        text="""Ruby Jenkins
DevOps Engineer
ruby.jenkins@example.com
Skills
Ruby on Rails, Jenkins, Terraform, Go
Experience
DevOps Engineer, Etsy, London, UK, 2016 - 2024
Ruby Jenkins ran the CI platform on Jenkins.
""",
        hidden=("Ruby Jenkins", "ruby.jenkins"),
        kept=("Ruby on Rails, Jenkins, Terraform, Go", "Etsy, London, UK, 2016 - 2024"),
    ),
    Sample(
        id="contact_details_in_a_side_column",
        text="""PROFILE CONTACT
Android engineer who cares about speed. +20 2 2735 4412
Worked on apps with 10 000 000 users. hossam.zaki@example.com
EXPERIENCE linkedin.com/in/hossamzaki
Android Engineer, Halan, 2019 - 2024 Hossam Zaki
Kotlin, Jetpack Compose, Coroutines
""",
        hidden=("2735", "hossam", "Hossam", "Zaki", "linkedin.com/in"),
        kept=("Android Engineer, Halan, 2019 - 2024", "10 000 000 users", "Kotlin"),
        filename="Hossam_Zaki_CV_2024.pdf",
    ),
    Sample(
        id="references_in_the_middle",
        text="""Mona Saad
Data Engineer
mona@example.com
References
John Smith
Director, Acme Corp
john.smith@acme.example
Skills
Python, Spark, Airflow
""",
        hidden=("Mona", "Saad", "John", "Smith", "Acme"),
        kept=("Data Engineer", "Python, Spark, Airflow"),
    ),
    Sample(
        id="arabic",
        text="""السيرة الذاتية
سارة محمود الشناوي
مهندسة برمجيات | القاهرة، مصر
البريد الإلكتروني: sara.elshenawy@example.com | الهاتف: 01012345678
العنوان: ١٢ شارع التحرير، الدقي، الجيزة، مصر
تاريخ الميلاد: 12/03/1995
الحالة الاجتماعية: عزباء
الجنسية: مصرية
الرقم القومي: ٢٩٥٠٣١٢٠١٠١٢٣٤
الخبرات
مهندسة برمجيات أولى، شركة فوري، 2021 - 2025
قامت سارة ببناء خدمات Python و FastAPI
التعليم
بكالوريوس علوم الحاسب، جامعة عين شمس، 2017
المراجع
أحمد حسن، مدير تقني، 01198765432
""",
        hidden=(
            "سارة",
            "الشناوي",
            "sara",
            "01012345678",
            "التحرير",
            "الدقي",
            "12/03/1995",
            "عزباء",
            "مصرية",
            "٢٩٥٠٣١٢٠١٠١٢٣٤",
            "أحمد",
            "01198765432",
        ),
        kept=(
            "مهندسة برمجيات",
            "القاهرة، مصر",
            "الجيزة، مصر",
            "شركة فوري، 2021 - 2025",
            "Python و FastAPI",
            "جامعة عين شمس، 2017",
        ),
    ),
    Sample(
        id="arabic_labelled_name",
        text="""بيانات شخصية
الاسم: خالد عبد الرحمن
السن: 31 سنة
الديانة: مسلم
الموقف من التجنيد: معفى
رقم الهاتف: +966 55 123 4567
الإقامة: الرياض، المملكة العربية السعودية
المهارات
Laravel, PHP, MySQL
الخبرة العملية
مطور ويب في شركة سلة، جدة، 2018 - 2023
""",
        hidden=("خالد", "عبد الرحمن", "31", "مسلم", "معفى", "123 4567"),
        kept=(
            "الرياض، المملكة العربية السعودية",
            "Laravel, PHP, MySQL",
            "شركة سلة، جدة، 2018 - 2023",
        ),
    ),
    Sample(
        id="facts_run_together",
        text="""Tarek Nabil Software Engineer
Cairo Egypt 01001112223 tarek.nabil@live.com
Date of birth 5 June 1992 Nationality Egyptian Driving licence: B
Birth date: 01/01/1990    Status: Married
Experience
Software Engineer Orange Labs 2018-2021
""",
        hidden=("Tarek", "Nabil", "01001112223", "June 1992", "Egyptian", "1990", "Married"),
        kept=(
            "Software Engineer",
            "Cairo Egypt",
            "Driving licence: B",
            "Orange Labs 2018-2021",
        ),
    ),
    Sample(
        id="two_line_name_without_an_email",
        text="""MAHA
ZIDAN
Architect
Autodesk Revit, AutoCAD
Dublin, Ireland D02 X285
Experience
Architect, Dar Al-Handasah, London SW1A 1AA, 2016 - 2021
Maha Zidan led 12 projects.
""",
        hidden=("Maha", "Zidan", "D02 X285"),
        kept=("Architect", "Autodesk Revit, AutoCAD", "Dublin, Ireland", "Dar Al-Handasah"),
    ),
    Sample(
        id="surname_first",
        text="""Mansour, Nadia
Accountant
n.mansour@example.com
Experience
Accountant, KPMG, 2015 - 2020
Trained by Nadia: 6 juniors.
""",
        hidden=("Mansour", "Nadia"),
        kept=("Accountant, KPMG, 2015 - 2020", "6 juniors"),
    ),
    Sample(
        id="spaced_out_letters",
        text="""N O U R S A M I R
S O F T W A R E E N G I N E E R
nour.samir@example.com
S K I L L S
Python, Go
""",
        hidden=("N O U R", "S A M I R", "nour"),
        kept=("S O F T W A R E E N G I N E E R", "S K I L L S", "Python, Go"),
    ),
    Sample(
        id="first_name_is_the_email",
        text="""Contact
fatma@fatmaomar.dev
www.fatmaomar.dev
Alexandria, Egypt
Fatma Omar
UX Designer
Experience
UX Designer at Swvl 2020 - 2023, hired by fatma
""",
        hidden=("Fatma", "Omar"),
        kept=("Alexandria, Egypt\n[name]\nUX Designer", "Swvl 2020 - 2023"),
    ),
]
