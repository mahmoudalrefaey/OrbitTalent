import { LIMITS as L, To, ToSetting, type HelpText } from "./text";

/** How soon we answer. Keep ar.tsx the same and /privacy the same. */
const SOON = "within 6 business days";

export const en: HelpText = {
  lang: "en",
  dir: "ltr",
  title: "How can we help?",
  description: "Answers about CV checks, tailoring, sharing your profile, hiring and your account, and a way to write to us.",
  intro: "Short answers to common questions. If yours isn't here, write to us.",
  groups: [
    {
      id: "job-seekers",
      title: "For job seekers",
      items: [
        {
          id: "files",
          q: "Which CV files can I use?",
          a: [
            `A PDF or a Word file (.docx), up to ${L.sizeMB} MB. In a PDF, we read the first ${L.pages} pages. You can keep up to ${L.cvs} CVs.`,
            "A scan or a photo of a CV won't work, because it has no text to read. Files with a password and old Word files (.doc) don't work either: save them again as a PDF or .docx first.",
          ],
        },
        {
          id: "make-cv",
          q: "How do I make a new CV?",
          a: [
            <>Open <To to="/me/cvs/new">Make a CV</To> and follow the steps. Write about your work, education and skills in your own way. Then AI can improve the wording, and you choose a design, a colour, and what to include. You see the real CV while you choose. Download it as a PDF or save it to My CVs. It&apos;s free, and it doesn&apos;t use up your monthly checks.</>,
            <>What you write is saved in your <To to="/me/profile">profile</To>, so you don&apos;t type it twice. You can make it in English or Arabic, but we don&apos;t translate what you wrote. Personal details, such as your birth date, are left out unless you switch them on.</>,
            "A saved CV doesn't change when your profile does. To update it, choose Make a new version in My CVs.",
          ],
        },
        {
          id: "wording",
          q: "What does Improve my CV do?",
          a: [
            "AI rewrites your summary, jobs, education details and projects so they read clearly and sound like a person wrote them. It never touches names, employers, job titles, dates, grades or skills. It writes in the language you wrote in.",
            "It must not add anything you didn't write, and we check for that. Still, it can make mistakes, so read each part. You can use the improved wording, edit it, or keep your own words. If a part says very little, you may see a question that helps you add more.",
            `You get ${L.improvements} improvements a month. One covers everything that's new or changed. Your own words stay in your profile.`,
          ],
        },
        {
          id: "check",
          q: "How does a CV check work?",
          a: [
            <>Choose a CV and paste the job description on <To to="/me/assess">Check my CV for a job</To>. We compare what the job asks for with what your CV shows. It usually takes under a minute.</>,
            "You then see what fits, what's missing and what to improve first, with the lines in your CV that we based it on.",
          ],
        },
        {
          id: "score",
          q: "What does the score mean?",
          a: [
            "It shows how well this CV matches this job, from 0 to 100. 80 or more is a strong fit, 65 to 79 is good, 45 to 64 is partial, and below that is early.",
            "It isn't a score for you as a person, and it can be wrong. The same CV gets a different score for a different job. No employer sees it.",
          ],
        },
        {
          id: "tailoring",
          q: "What can tailoring change in my CV?",
          a: [
            "It suggests clearer wording for lines that are already there. You accept or reject each one, and your original file stays as it is.",
            "It isn't allowed to add a number, a date, an employer or a skill that your CV and profile don't show. We check every suggestion for that, but read each one before you accept it.",
          ],
        },
        {
          id: "limits",
          q: "What's free?",
          a: [
            `Every month you get ${L.checks} CV checks, ${L.tailorings} tailorings and ${L.improvements} CV improvements. Checking a CV again after tailoring counts as a check. They start again on the 1st.`,
            <>What you&apos;ve used is in <To to="/me/settings/subscription">Settings, Subscription</To>.</>,
          ],
        },
        {
          id: "who-sees",
          q: "Who can see my CV?",
          a: [
            "Employers can't see the CVs, scores or tailored versions in your account. Your profile is private too, until you make it public.",
            <>AI helps read your CV, after our software takes out your name, contact details and other private details. The <To to="/privacy">privacy page</To> says more.</>,
          ],
        },
        {
          id: "share",
          q: "How do I share my profile?",
          a: [
            <>Open <To to="/me/profile">Profile</To>, choose what people can see, and make it public. You get a link to send to anyone. You can switch it off at any time, and the link stops working.</>,
          ],
        },
        {
          id: "details",
          q: "Why do you ask for my birth date, nationality and phone number?",
          a: [
            "Some employers ask for them, so we keep them ready in your profile. Your birth date also tells us you're 18 or older.",
            "Only you see them unless you choose to show them on a public profile. They never go to the AI and never change a score.",
          ],
        },
      ],
    },
    {
      id: "hiring-teams",
      title: "For hiring teams",
      items: [
        {
          id: "role",
          q: "How do I set up a role?",
          a: [
            <>Start at <To to="/onboarding">Set up a new role</To>. Give it a title and paste the job description. We suggest what to look for, and you can change all of it before you add any CVs.</>,
          ],
        },
        {
          id: "uploads",
          q: "Which CVs can I upload, and how many?",
          a: [
            `PDF or Word files (.docx), up to ${L.sizeMB} MB each and ${L.atOnce} at a time. Scans and files with a password don't work.`,
            `You can upload ${L.uploads} CVs a month. Deleting one doesn't give it back.`,
          ],
        },
        {
          id: "rules",
          q: "What do automatic rules do?",
          a: [
            "They move, shortlist or reject people after their CV is scored, for example when a must-have is missing. Nothing happens automatically until you add a rule on a role's Automation page.",
            "The first rule that changes someone's stage wins. People who are already hired, rejected or withdrawn are left alone. You can see which rule moved someone and move them back, and it's a good idea to look through the people a rule rejected.",
          ],
        },
      ],
    },
    {
      id: "account",
      title: "Account and privacy",
      items: [
        {
          id: "no-email",
          q: "The confirmation email didn't arrive",
          a: [
            "Look in your spam folder first, and check that the address is right. The link works for 15 minutes.",
            <>To get a new one, <To to="/signup">sign up</To> again with the same address.</>,
          ],
        },
        {
          id: "password",
          q: "I forgot my password",
          a: [<>Ask for a <To to="/forgot-password">link to choose a new one</To>. It arrives by email. If you joined with Google, you can keep signing in with Google.</>],
        },
        {
          id: "devices",
          q: "Someone else may be using my account",
          a: [
            <>Open <ToSetting id="devices">Settings, Devices</ToSetting> to see where you&apos;re signed in, and sign out any you don&apos;t know. Then change your password in <ToSetting id="security">Security</ToSetting>.</>,
            "A signed-out device can take up to an hour to notice. The country is an estimate, so a VPN or a phone network can show another one.",
          ],
        },
        {
          id: "download",
          q: "How do I get a copy of my data?",
          a: [<>Press the button in <ToSetting id="data">Settings, My data</ToSetting>. You get one ZIP file, up to 5 times a day.</>],
        },
        {
          id: "delete",
          q: "How do I delete my account?",
          a: [
            <>Open <ToSetting id="delete">Settings, Delete account</ToSetting>. We email you a code to make sure it&apos;s you. Everything is then deleted, and we can&apos;t bring it back.</>,
            "You can't join again with the same email for 7 days. The same goes for an old address after you change your email.",
          ],
        },
      ],
    },
  ],
  notFound: "Didn't find your answer?",
  contact: {
    title: "Write to us",
    description: "Send Orbit Talent a question, a problem or an idea, and see when to expect an answer.",
    intro: "A question, a problem or an idea: a person reads every message and answers by email.",
    toHelp: "See common questions",
    before: {
      title: "Before you write",
      items: [
        "Look at the common questions first. The answer may already be there.",
        "If it's about your account, use the email address you sign in with.",
        "If something went wrong, tell us which page you were on, what you did, and the exact words you saw.",
        "Never send your password, a sign-in code or an ID number. We don't need them to help you.",
      ],
    },
    after: {
      title: "What happens next",
      items: [
        "We receive it. When the page says \"Your message is sent\", it's on its way to our inbox. You won't get a copy by email.",
        "A person reads it and looks into it.",
        `We answer by email ${SOON}. If you don't see our answer by then, look in your spam folder.`,
      ],
    },
    form: {
      email: "Your email",
      subject: "Subject",
      message: "Message",
      send: "Send message",
      noEmail: "Enter your email, so we can answer",
      badEmail: "Enter a valid email address",
      noSubject: "Enter a subject",
      noMessage: "Write your message",
      notSent: "Your message wasn't sent",
      tryAgain: "What you wrote is still here. Please try again in a few minutes.",
      tooMany: "We can't take more messages today. What you wrote is still here: copy it, and send it again tomorrow.",
      sent: "Your message is sent",
      answerTo: "We'll answer to",
      soon: SOON,
      another: "Write another message",
    },
  },
};
