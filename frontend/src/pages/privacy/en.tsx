import { HUMAN_CHECK } from "@/lib/human";
import { MAIL, type Notice } from "./notice";

export const en: Notice = {
  lang: "en",
  dir: "ltr",
  title: "Privacy at Orbit Talent",
  description: "What Orbit Talent keeps about you, why, who else handles it, what the AI sees, and what you can ask us to do.",
  updated: "Last updated",
  contents: "On this page",
  intro: "Orbit Talent checks CVs against jobs. This page says what we keep about you, why we keep it, who else handles it, and what you can ask us to do.",
  sections: [
    {
      id: "short",
      title: "In short",
      body: [
        {
          points: [
            "Employers can't see a job seeker's CVs, scores or tailored versions.",
            "Before AI reads a CV, our software takes out the name, contact details and other private details.",
            "We don't sell your data, show ads or use tracking tools.",
            "You can delete your account in the app at any time. Job seekers can also delete a single CV.",
          ],
        },
      ],
    },
    {
      id: "who",
      title: "Who we are",
      body: [
        { p: <>Orbit Talent runs www.orbit-talent.com and is responsible for how the data on this page is used. Write to {MAIL} about anything here.</> },
        { p: "Orbit Talent is for people aged 18 or older." },
      ],
    },
    {
      id: "collect",
      title: "What we collect",
      body: [
        {
          rows: [
            ["Your account", "Your name, your email address and your password, stored in a scrambled form that can't be turned back into the password. Hiring teams can add their role and company. If you use Google, it gives us your name, your email address, a link to your profile picture and a number for your account. We never see your Google password."],
            ["A job seeker's CVs", "The file and its text, the jobs you compare it with, and the results: scores, suggestions and tailored versions. A CV they make here and save is kept here too. Birth date, nationality and other personal details are in it only if the job seeker switches them on."],
            ["A job seeker's profile", "When they join, we ask for their birth date, gender, nationality, country, city and phone number. They can also tell us their military service, marital status and driving licence, but those are optional. The rest is what they choose to save, here or while they make a CV: a photo, other contact details, work, education, skills, projects and the kind of job they want. If they ask AI to improve the wording, we keep its version next to their own words. They can change or clear any of it later. The profile is private until they make it public. Then anyone with their link can see the parts they switched on, and could copy them. Contact and personal details, salary and visa are off unless they switch them on. We ask search engines not to list public profiles."],
            ["A hiring team's work", "The jobs you set up, the CVs you upload, and each person's progress, such as stages and decisions."],
            ["Use and security", "The internet address (IP), the browser and the times you sign in with, and how much of the service you've used. Settings shows you each device you're signed in on, with a country that our own server estimates from the address."],
            ["Messages to us", "If you write to us from the \"Write to us\" page: your email address, the subject, the message and, if you're signed in, which account it came from. They go to our mailbox and aren't saved in the app."],
          ],
        },
        { p: "We need your name and an email address to open an account. Job seekers also need to give the details listed above as part of joining. To check a CV, we need the CV. The rest is up to you." },
        { p: "A CV can hold sensitive details, such as religion or health. We don't need them, and it's better to leave them out." },
      ],
    },
    {
      id: "why",
      title: "Why we use it",
      body: [
        {
          rows: [
            ["To run your account", "We need the data to give you the service you asked for (a contract). That includes account emails, such as the one that confirms your address. We don't send newsletters."],
            ["To start a job seeker's profile", "Some employers ask for details such as age, nationality or a phone number, so we ask for them when you join and keep them ready in your profile. Your birth date also tells us you're 18 or older. You agree to this when you join (consent). Only you see these details until you make your profile public and choose to show them. They never go to the AI or change a score, and you can clear them at any time."],
            ["To check, improve and tailor a job seeker's CV", "You agree to this when you join (consent). You can take it back at any time by deleting your CVs or your account, or by writing to us. That doesn't undo what was done before."],
            ["To keep the service safe and working", "We have a fair reason to stop misuse and fix faults (legitimate interest). Usage limits and technical logs are there for this."],
          ],
        },
      ],
    },
    {
      id: "ai",
      title: "What the AI sees",
      body: [
        { p: "An AI from an outside provider helps read CVs, score them and suggest wording. First, our software takes out the person's name, email, phone number, social links, websites, street address, date of birth, ID numbers, personal facts such as marital status or religion, and the whole references section." },
        { p: "The AI provider gets what's left: job titles, employers, schools, dates, skills, city and country. It also gets job descriptions as they were pasted, and what hiring teams type into search, without names or contact details." },
        { p: "When a job seeker tailors a CV, the provider also gets the work, education, skills and projects saved in their profile, with private details taken out in the same way. It never gets the rest of the profile, such as the photo, personal details, phone, links, salary or visa." },
        { p: "When a job seeker asks AI to improve the wording of a new CV, the provider gets what they wrote in their summary and about their jobs, education and projects, with the job titles, employers, schools and project names. If one of these texts has private details in it, we don't send that text." },
        { p: "There is one exception about websites. A job seeker's own website is often their portfolio, so the AI may see its address in their own CVs and texts if they agree. It can't open the site. The address often has the person's name in it. People who joined before 2 January 2027 are asked first, on the Wording step of Make a CV. Anyone with a website in their profile can change their mind there, and everyone can write to us. We always take out social links, and every website in the CVs that hiring teams upload." },
        { p: "The software follows rules, so it can miss a detail that's written in an unusual way. It doesn't take out other people's names in your work history. And a work history can sometimes point to one person, even without a name." },
        { p: "For now we use the provider's free plan. On that plan, it may use what we send to improve its products, and people who work there may read it." },
      ],
    },
    {
      id: "share",
      title: "Who else handles your data",
      body: [
        {
          rows: [
            ["Database and files", "One company stores our database, sign-in details and CV files, in Ireland."],
            ["Our software", "One company runs our software, in the Netherlands. Its technical logs may be kept in the United States."],
            ["Emails", "One company delivers our emails, so it handles your email address and any message you send from the \"Write to us\" page. It keeps its data in the European Union. Another runs the mailbox where your messages arrive."],
            ["This website", `One company delivers it from places all over the world, and another provides the fonts on our pages. Both receive your internet address (IP).${HUMAN_CHECK ? " When you sign up, sign in, or ask us for a link or a code by email, the first one also checks that you're a person and not a robot. For that it looks at your internet address and at details of your browser." : ""}`],
            ["AI", "The outside AI provider described above. It may handle the text outside Europe and outside your country."],
            ["Google", "Runs sign-in with Google, if you use it."],
          ],
        },
        { p: "So your data is likely to leave the country you live in. We don't give it to advertisers or sell it to anyone. We'd give it to an authority only if the law requires it." },
      ],
    },
    {
      id: "uploaded",
      title: "If a company uploaded your CV",
      body: [
        { p: "Companies upload the CVs of people they're considering. The company decides why your CV is used and for how long, and we handle it for them. The AI sees these CVs in the same way, with private details taken out first." },
        { p: "To see, correct or delete that CV, ask the company first. If you write to us, we'll pass it on and help them answer you." },
      ],
    },
    {
      id: "decisions",
      title: "Scores and automatic decisions",
      body: [
        { p: "Scores come from software, including AI. They're suggestions, and they can be wrong." },
        { p: "When you check your own CV, only you see the result, and nobody decides anything about you." },
        { p: "Hiring teams can set rules that move, shortlist or reject people automatically, for example below a certain score. If you think that happened to you, ask the company to have a person look at your application." },
      ],
    },
    {
      id: "keep",
      title: "How long we keep it",
      body: [
        { p: "We don't delete anything on a timer. We keep your data until it's deleted in one of these ways:" },
        {
          rows: [
            ["A job seeker deletes a CV", "Its file, text and results go. Answers we saved from the AI stay until you delete your account. What you added to your profile stays too."],
            ["A job seeker clears their profile", "Everything saved in it goes, including the photo and the improved wording, and a public link stops working. Answers we saved from the AI stay until you delete your account. You can do this on the Profile page."],
            ["A job seeker deletes their account", "Everything goes: your profile, CVs, results, saved AI answers, usage and your sign-in. You can do this in Settings."],
            ["A hiring team deletes a person or a job", "The CV's file, text and results go. Answers we saved from the AI stay until the hiring account is deleted."],
            ["A hiring team deletes its account", "Everything goes: jobs, uploaded CVs, results, saved AI answers, usage and your sign-in. You can do this in Settings."],
          ],
        },
        { p: "After an account is deleted, we keep a scrambled code made from its email address and account number for 7 days. It only stops the same person from joining again in that time to reset the free limits. If you change your email, we keep such a code for the old address for 7 days too. Then we erase it." },
        { p: "Messages you send us stay in our mailbox, also after you delete your account. Ask us if you want them deleted." },
        { p: "The companies that run our service keep their own technical logs for periods they set." },
      ],
    },
    {
      id: "rights",
      title: "What you can ask for",
      body: [
        {
          points: [
            "To see your data and get a copy of it, also in a form you can take elsewhere. Settings has a button to download it.",
            "To correct it, or to delete it.",
            "To stop or limit how we use it.",
            "To take back your agreement about your CV.",
          ],
        },
        { p: <>Write to {MAIL} from the email address on your account, if you have one. We answer within 6 working days.</> },
      ],
    },
    {
      id: "browser",
      title: "What your browser keeps",
      body: [
        { p: "We don't use cookies for ads or for counting visits. Your browser keeps your sign-in, your choices about how the site looks (light or dark, the layout, and what you folded away in Settings), and one choice about how lists are shown." },
        { p: `On the sign-up and sign-in pages, the Google button runs a script from Google, which may set cookies of its own.${HUMAN_CHECK ? " The check that you're a person runs a script from the company that delivers this website." : ""}` },
      ],
    },
    {
      id: "changes",
      title: "Problems and changes",
      body: [
        { p: "If a security problem puts your data at risk, we'll tell the authority and the people affected, as the law requires." },
        { p: "When this page changes, so does the date at the top. If we want to use job seekers' CVs in a new way, we'll ask for your agreement again first." },
      ],
    },
  ],
};
