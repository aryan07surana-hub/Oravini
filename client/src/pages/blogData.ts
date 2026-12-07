// Blog content for oravini.com/blog. Pure data, no React imports, so the
// server (server/seoMeta.ts) and the prerender build can both read post
// metadata without pulling in component code. Rendering lives in
// blogPages.tsx.

export interface BlogSection {
  heading: string;
  paragraphs: string[];
}

export interface BlogLink {
  href: string;
  label: string;
}

export interface BlogFaq {
  q: string;
  a: string;
}

export interface BlogPost {
  slug: string; // /blog/<slug>
  title: string; // <title> and og:title
  description: string; // meta description
  h1: string;
  datePublished: string; // ISO date
  readingTime: string;
  intro: string;
  sections: BlogSection[];
  faq?: BlogFaq[]; // visible FAQ, also emitted as FAQPage JSON-LD when present
  related: BlogLink[]; // internal links shown at the end of the post
}

export const BLOG_INDEX_META = {
  title: "Oravini Blog: Instagram DM Automation, Webinars & Creator Growth",
  description:
    "Practical guides for creators and personal brands: Instagram DM automation, choosing a webinar platform, ManyChat alternatives and growing with AI tools.",
  canonical: "https://oravini.com/blog",
};

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "how-to-choose-manychat-alternative",
    title: "How to Choose a ManyChat Alternative in 2026: A Creator's Checklist | Oravini Blog",
    description:
      "A practical checklist for picking a ManyChat alternative: Instagram DM features, pricing model, extra channels and what happens to your data. Built for creators who sell with webinars and funnels.",
    h1: "How to Choose a ManyChat Alternative in 2026",
    datePublished: "2026-11-25",
    readingTime: "5 min read",
    intro:
      "ManyChat is often the first DM automation tool creators try, and plenty eventually look for an alternative. The reasons are usually the same: costs that scale with contacts, features locked behind tiers, and a tool that stops at the DM when your business runs on webinars, funnels and follow-up. Here is a checklist to evaluate any alternative before you switch.",
    sections: [
      {
        heading: "Start with the DM features you actually use",
        paragraphs: [
          "List what you rely on today: comment-to-DM triggers, keyword replies, story mention replies, welcome messages for new followers, or broadcast sequences. Any alternative worth switching to should cover your top three on day one, not on a roadmap.",
          "Check Instagram's official API limits too. Tools that promise unlimited everything usually hit the same platform caps, so judge them on reliability and deliverability instead of headline claims.",
        ],
      },
      {
        heading: "Look at how the price grows",
        paragraphs: [
          "Most DM tools price by contact count. That works until a viral post adds ten thousand contacts in a weekend and your bill jumps with it. Before switching, model the price at three times your current audience, not today's.",
          "Credit-based or flat plans are easier to predict. The question to ask: what does this cost me in my best month, not my worst?",
        ],
      },
      {
        heading: "Check what happens after the DM",
        paragraphs: [
          "A DM automation that captures a lead is step one. Step two is the webinar invite, the funnel page, the follow-up sequence and the sale. If your DM tool cannot do those, you will glue four tools together with Zapier and lose leads in the gaps.",
          "This is the main reason creators move to all-in-one platforms: the DM, the webinar registration, the replay and the CRM live in one place, so every conversation has somewhere to go.",
        ],
      },
      {
        heading: "Ask about your data before you migrate",
        paragraphs: [
          "Can you export your contacts and conversation history? Can you recreate your automations quickly, and is there migration help? A tool that makes leaving painful is betting you will stay for the wrong reason.",
        ],
      },
      {
        heading: "Where Oravini fits",
        paragraphs: [
          "Oravini combines Instagram DM automation with webinars, video hosting, funnels, CRM and AI content tools in one platform, with a free plan to test the waters. If your checklist ends at DMs, a dedicated tool may be enough. If it continues to webinars and funnels, an all-in-one will save you the glue work.",
        ],
      },
    ],
    related: [
      { href: "/manychat-alternative", label: "Oravini as a ManyChat alternative" },
      { href: "/vs/manychat", label: "Oravini vs ManyChat, feature by feature" },
      { href: "/instagram-dm-automation", label: "Instagram DM automation in Oravini" },
    ],
  },
  {
    slug: "instagram-dm-automation-guide",
    title: "Instagram DM Automation for Creators: A Practical Setup Guide | Oravini Blog",
    description:
      "Set up Instagram DM automation that converts without feeling robotic: comment-to-DM triggers, keyword replies, welcome messages and how to connect DMs to your webinar funnel.",
    h1: "Instagram DM Automation for Creators: A Practical Setup Guide",
    datePublished: "2026-11-25",
    readingTime: "6 min read",
    intro:
      "Every creator hits the same wall: a post takes off, hundreds of comments ask for the link, and manually replying means losing most of them. DM automation solves the volume problem, but done badly it feels like a bot and burns trust. This guide covers the setups that convert and the mistakes that get accounts muted.",
    sections: [
      {
        heading: "The three automations worth setting up first",
        paragraphs: [
          "Comment-to-DM: a follower comments a keyword like GUIDE or PRICE, and gets an instant DM with the link. This is the highest-converting automation most creators have, because the follower asked first.",
          "Keyword replies inside DMs: when someone messages you a word like WEBINAR, they get the registration link immediately, at 2am, without you touching the phone.",
          "Welcome messages for new followers: a short hello with one useful link. Keep it to two sentences. Anything longer reads like a pitch.",
        ],
      },
      {
        heading: "Write messages that sound like you",
        paragraphs: [
          "The difference between automation that converts and automation that annoys is voice. Write your automated messages the way you actually talk. Use the follower's first name, keep it short, and make the next step one tap.",
          "Avoid stacking questions in one message. One message, one ask. If they reply, your automation should hand the conversation to a sequence or to you, not fire another wall of text.",
        ],
      },
      {
        heading: "Connect the DM to somewhere that closes",
        paragraphs: [
          "A DM with a bare link wastes the moment. Send people to a page built for the next step: a webinar registration, a free resource with an email capture, or a booking page. Then track who clicked, who registered and who bought.",
          "In Oravini, DM automation connects directly to your webinars, funnels and CRM, so a comment on a reel can become a tracked webinar attendee without exporting a single CSV.",
        ],
      },
      {
        heading: "Stay inside Instagram's rules",
        paragraphs: [
          "Use a tool built on Instagram's official API. Browser bots and unofficial apps put your account at risk. Keep broadcasts relevant, make opting out easy, and do not message people who never engaged with you first.",
        ],
      },
    ],
    related: [
      { href: "/instagram-dm-automation", label: "Instagram DM automation in Oravini" },
      { href: "/webinar-platform", label: "The webinar platform your DMs should point to" },
      { href: "/manychat-alternative", label: "Oravini as a ManyChat alternative" },
    ],
  },
  {
    slug: "webinar-platform-guide",
    title: "What Creators Should Look For in a Webinar Platform in 2026 | Oravini Blog",
    description:
      "Registration pages, live room engagement, automatic replays and CRM tracking: the webinar platform features that actually move sales for creators and coaches, and the ones that are noise.",
    h1: "What Creators Should Look For in a Webinar Platform",
    datePublished: "2026-11-25",
    readingTime: "5 min read",
    intro:
      "For creators and coaches, a webinar is not a meeting. It is the sales floor. The platform you pick decides how many registrants show up, how long they stay and how many buy. Here is what matters, in order of impact.",
    sections: [
      {
        heading: "Registration that does not leak",
        paragraphs: [
          "Every extra field on a registration form costs you signups. Look for a platform with clean, fast registration pages you can brand, automatic confirmation and reminder emails, and one-click calendar adds. Reminders alone routinely decide whether show-up rates land at 25% or 45%.",
        ],
      },
      {
        heading: "A live room built for selling",
        paragraphs: [
          "Chat, Q&A and polls keep people watching, but the feature that pays is the timed offer: a buy button that appears when you make the pitch. If your platform cannot show an offer inside the room, you are asking viewers to remember a link until the stream ends. Most will not.",
          "Also check the basics under load: does video stay smooth with 500 attendees, and does it work on a phone browser without an app install?",
        ],
      },
      {
        heading: "Replays that keep selling",
        paragraphs: [
          "Half your audience will miss the live session. An automatic replay page, sent within an hour of the webinar ending, recovers a big share of those lost sales. Bonus points if the replay page can carry its own offer and expiry timer.",
        ],
      },
      {
        heading: "Every attendee in your CRM",
        paragraphs: [
          "The webinar is the middle of the funnel, not the end. You want every registrant, attendee, question-asker and buyer tagged in a CRM so follow-up emails and DMs go to the right people. A platform that exports a spreadsheet an hour later is already too slow; the hottest moment to follow up is right after the session.",
          "Oravini's webinar platform is built around exactly this loop: registration page, live room with chat, Q&A, polls and offers, automatic replays, and every attendee tracked in the same CRM that runs your DM automation and funnels.",
        ],
      },
    ],
    related: [
      { href: "/webinar-platform", label: "Oravini's webinar platform" },
      { href: "/instagram-dm-automation", label: "Fill your webinar room from Instagram DMs" },
      { href: "/vs/manychat", label: "Oravini vs ManyChat" },
    ],
  },
  {
    slug: "how-to-make-money-with-webinars",
    title: "How to Make Money with Webinars: A Practical Guide for Creators | Oravini Blog",
    description:
      "How creators and coaches make money with webinars: pick the right offer, fill the room, pitch without pressure and follow up. A step-by-step guide with no hype.",
    h1: "How to Make Money with Webinars",
    datePublished: "2026-11-27",
    readingTime: "6 min read",
    intro:
      "Webinars make money in one way: they put a clear offer in front of people who already want what you teach, for long enough that they trust you. The tools matter less than that. Here is how creators and coaches turn a one-hour session into revenue, in the order the work actually happens.",
    sections: [
      {
        heading: "Start with the offer, not the topic",
        paragraphs: [
          "Most failed webinars begin with a topic the host likes. Profitable ones begin with an offer that already sells in smaller conversations, such as a coaching program, a course, a done-with-you service or a paid community. Write the offer in one sentence and the buyer it is for. Then pick the webinar topic that makes that buyer say, I need the thing you are about to sell me.",
          "A good test: if a viewer finished the webinar and bought nothing, would they still have learned something real? If yes, you have a topic. If the webinar only works as a pitch, people can tell.",
        ],
      },
      {
        heading: "Pick a format that fits how you sell",
        paragraphs: [
          "A live session lets you answer questions and read the room, and it adds urgency because the pitch happens once. A recorded or evergreen session lets you reuse your best performance every week, but loses the live back-and-forth. Many creators run it live until the pitch is working, then keep the replay running behind a registration page.",
          "Do not rebuild your whole business around a format. Run the live version four or five times, note which questions come up, and fix the slides before you record anything.",
        ],
      },
      {
        heading: "Get the right people into the room",
        paragraphs: [
          "Ten warm people beat a hundred cold ones. Your best sources are the places where people already raise their hand: comments on posts, DMs, your email list and a clear link in your bio. A comment-to-DM trigger that sends the registration link to everyone who comments a keyword is one of the simplest ways to turn attention into signups.",
          "Keep the registration page short. A name, an email, the date and one line on what they will walk away with is enough. Tag each signup with where it came from so you learn which post filled the room.",
        ],
      },
      {
        heading: "Pitch once, clearly, and tell them what happens next",
        paragraphs: [
          "People do not mind being sold to. They mind being surprised by it. Say at the start that you will share how you work with clients at the end, then teach properly and make the pitch when you said you would. Cover who the offer is for, who it is not for, what they get and how to join.",
          "Put the buy or booking link where viewers can click it the moment you finish speaking. A link they have to type from memory loses most of the room.",
        ],
      },
      {
        heading: "Follow up like the session never ended",
        paragraphs: [
          "Most sales from a webinar do not happen in the room. They happen in the next two days. Send the replay to people who missed it, send the offer again to people who stayed but did not buy, and reach out personally to anyone who clicked the offer. Treat these as three different groups.",
          "This is where tracking pays off. If your platform records who registered, how long they watched and who clicked, you can follow up with the people who showed interest and skip the rest. Oravini keeps the webinar, the replay and the CRM together for exactly this reason.",
        ],
      },
      {
        heading: "Measure four numbers and fix one at a time",
        paragraphs: [
          "Track registration rate on your page, show rate, how long people stay and how many click the offer. When sales are low, one of those is the leak. Low show rate points to reminders and timing. A drop-off in the first fifteen minutes points to your opening. Plenty of clicks with few sales points to the offer or the checkout page.",
        ],
      },
    ],
    related: [
      { href: "/blog/how-to-structure-a-webinar-that-sells", label: "How to structure a webinar that sells" },
      { href: "/blog/how-to-increase-webinar-attendance", label: "How to increase webinar attendance" },
      { href: "/webinar-platform", label: "Oravini's webinar platform" },
    ],
  },
  {
    slug: "how-to-structure-a-webinar-that-sells",
    title: "How to Structure a Webinar That Sells: A Section-by-Section Outline | Oravini Blog",
    description:
      "A section-by-section structure for a webinar that sells: the opening, the teaching, the transition, the offer and the Q&A, with timing for a 60 to 75 minute session.",
    h1: "How to Structure a Webinar That Sells",
    datePublished: "2026-11-27",
    readingTime: "6 min read",
    intro:
      "A webinar that sells has a simple shape: earn attention, teach something useful, show how your offer is the next step, then make it easy to say yes. The details change by niche, but the order rarely does. Below is a structure you can adapt for a 60 to 75 minute session, with rough timing for each part.",
    sections: [
      {
        heading: "The opening (first 5 minutes)",
        paragraphs: [
          "Say who the session is for and what they will leave with. Then tell them what will happen: you will teach for most of the hour, take questions and, near the end, explain how people can work with you. Saying this out loud removes the surprise from the pitch.",
          "Skip long introductions about yourself. One or two sentences of credibility that match the problem are enough. Viewers decide whether to stay in the first few minutes, so get to the point.",
        ],
      },
      {
        heading: "The teaching (about 30 minutes)",
        paragraphs: [
          "Teach three ideas, not ten. Each one should change how the viewer thinks about the problem and point at the thing your offer fixes. A framework with names and steps is easier to remember and easier to refer back to in the pitch.",
          "Use one real example per idea, ideally from a client or from your own work. Show the before, what changed and the result. If you cannot share results, share the process and what you would do in their position.",
        ],
      },
      {
        heading: "The transition (about 5 minutes)",
        paragraphs: [
          "This is the part most hosts skip. Summarize what the viewer now knows, then say the honest next problem: knowing the framework is not the same as doing it well. Some people will implement it alone. Some will want help. That sets up the offer without pressure.",
        ],
      },
      {
        heading: "The offer (10 to 15 minutes)",
        paragraphs: [
          "Explain what is included, who it is for, who should not join, what the first month looks like and how to start. Include proof that matches the buyer, such as a short client story or a result with context. Be specific about outcomes you can stand behind and do not invent urgency you cannot honor.",
          "If you use a timed offer button in the live room, show it when you start this section so viewers can click while you are still talking.",
        ],
      },
      {
        heading: "Q&A and the second ask (10 to 15 minutes)",
        paragraphs: [
          "Take questions from chat. Many of them are buying questions in disguise, such as whether the offer fits a specific situation. Answer honestly, including when the answer is that it is not a fit. Finish by repeating the next step and where the link is.",
        ],
      },
      {
        heading: "What to prepare around the session",
        paragraphs: [
          "The structure only works if the rest is in place: a registration page that matches the topic, reminders so people show up, a replay page that carries the same offer, and a CRM view of who watched and who clicked. Running those in one place, as Oravini does, means you spend the week after the session following up instead of exporting spreadsheets.",
        ],
      },
    ],
    related: [
      { href: "/blog/how-to-make-money-with-webinars", label: "How to make money with webinars" },
      { href: "/blog/how-to-increase-webinar-attendance", label: "How to increase webinar attendance" },
      { href: "/automated-webinar-platform", label: "Run an evergreen webinar funnel" },
    ],
  },
  {
    slug: "how-to-increase-webinar-attendance",
    title: "How to Increase Webinar Attendance: 9 Fixes for Low Show Rates | Oravini Blog",
    description:
      "Low webinar attendance usually comes from a few fixable problems: timing, reminders, a weak registration promise and no replay plan. Nine practical fixes for creators and coaches.",
    h1: "How to Increase Webinar Attendance",
    datePublished: "2026-11-27",
    readingTime: "5 min read",
    intro:
      "It is normal for a good share of registrants not to show up. People sign up with good intentions and then life gets in the way. You cannot get everyone, but most hosts leave a lot on the table. These nine fixes cover the usual causes, from the registration page to what you do after the session.",
    sections: [
      {
        heading: "Make the promise specific",
        paragraphs: [
          "People attend things that solve a concrete problem. Replace a vague title such as Grow your business with a specific outcome and audience, such as how coaches book five discovery calls a week from Instagram. A specific promise gives registrants a reason to protect the time.",
        ],
      },
      {
        heading: "Register people close to the date",
        paragraphs: [
          "The longer the gap between signing up and the session, the more registrants forget. For most creator audiences, a few days to a week works well. If you run recurring sessions, point new signups at the next one instead of one three weeks away.",
        ],
      },
      {
        heading: "Pick a time your audience can actually attend",
        paragraphs: [
          "Look at when your audience is online and choose a time that suits most of them. If your followers sit across time zones, show the start time in each person's own time zone on the registration page and in reminders, so nobody does the maths wrong.",
        ],
      },
      {
        heading: "Send reminders that add something",
        paragraphs: [
          "A reminder that only repeats the time is easy to ignore. Add a reason to come: a preview of one thing you will cover, a template they will get or a question you will answer. Remind people shortly before the start as well, since the final nudge is what gets people to click the link.",
          "Add a one-click calendar link right after registration. A calendar entry is the best reminder because it sits where people already look.",
        ],
      },
      {
        heading: "Use the channels where your audience already talks to you",
        paragraphs: [
          "Email is the baseline. If your audience lives on Instagram, a DM that sends the join link just before you start can reach people who skipped the email. Keep it short, personal in tone and sent only to people who registered or asked for it.",
        ],
      },
      {
        heading: "Make joining effortless",
        paragraphs: [
          "Every step between a reminder and the live room loses people. A single link that opens in the browser, with no app to install and no extra sign-in, helps a lot. Test it on a phone, since many viewers will join from one.",
        ],
      },
      {
        heading: "Start on time and give people a reason to stay",
        paragraphs: [
          "Open with the promise and one early win, so people who joined late or on a phone get value fast. Use chat questions and polls in the first ten minutes. People who take part in the opening tend to stay for the pitch.",
        ],
      },
      {
        heading: "Have a replay plan",
        paragraphs: [
          "Even with good habits, some registrants will miss it. Send the replay soon after the session ends and set a clear window to watch it. A replay page that carries the same offer means a missed session is a delayed sale instead of a lost one.",
        ],
      },
      {
        heading: "Track attendance by source",
        paragraphs: [
          "Not all signups are equal. Registrants from a DM or a personal invite often attend more than people from a cold ad. If your platform tags each registrant with their source and shows who attended, you can put more effort into the sources that fill the room. Oravini records the source and UTM tags for every registration and shows show rate and stay rate for each webinar.",
        ],
      },
    ],
    related: [
      { href: "/blog/how-to-make-money-with-webinars", label: "How to make money with webinars" },
      { href: "/blog/how-to-structure-a-webinar-that-sells", label: "How to structure a webinar that sells" },
      { href: "/comment-to-dm-automation", label: "Send your webinar link by comment-to-DM" },
    ],
  },
  {
    slug: "how-to-analyze-competitor-content-instagram",
    title: "How to Analyze Competitor Content on Instagram (Step by Step) | Oravini Blog",
    description:
      "A 60-90 minute method to study competitor reels and carousels, find the hooks and gaps worth using, and turn it into a 4-week plan. No paid tools needed.",
    h1: "How to analyze competitor content on Instagram",
    datePublished: "2026-12-05",
    readingTime: "8 min read",
    intro:
      "Competitor content analysis on Instagram means pulling 5 to 10 accounts in your niche, logging their last 20 posts by hook, format and topic, and finding the patterns and the gaps. Plan on 60 to 90 minutes with a spreadsheet. You are not copying anyone. You are finding which angles already earn attention and which questions nobody answers well. Most creators skip this and guess. Here is the method I use.",
    sections: [
      {
        heading: "Step 1: Pick the right 8 accounts",
        paragraphs: [
          "Do not pick only the biggest names. Their audiences were built years ago, and their content works partly because of who they are. Pick three groups:",
          "\u2022 3 accounts clearly bigger than you in your exact niche",
          "\u2022 3 accounts about your size who post consistently",
          "\u2022 2 accounts smaller than you that are growing fast",
          "The fast-growing small accounts teach you the most. They have no famous name carrying the content, so what works for them is easier to copy as a structure.",
          "Go narrow. \"Fitness\" is not a niche. \"Strength training for women over 40\" is. An account only counts as a competitor if the same person could be choosing between it and you.",
          "Hypothetical illustration: you coach strength training for women over 40. A huge general fitness account is not your competitor. A coach who trains women over 40 with a different method is.",
        ],
      },
      {
        heading: "Step 2: Log the last 20 posts for each",
        paragraphs: [
          "Make a sheet with these columns: link, format (reel, carousel, single image), hook (the first line or first 2 seconds, word for word), topic, call to action, likes, comments, views for reels.",
          "Twenty posts per account gives you 160 rows. That sounds like a lot. It goes faster if you only copy the hook and the numbers. Skip captions.",
          "Compare each post only to that account's own average, never to other accounts.",
          "Hypothetical illustration: a post with 2,000 likes on an account that averages 300 is a winner. A post with 2,000 likes on an account that averages 5,000 is a miss.",
        ],
      },
      {
        heading: "Step 3: Mark the winners and read the hooks",
        paragraphs: [
          "Mark the top 3 posts per account by performance against its own average. Then read only the hooks, in a list, out loud. Hearing them makes repeated structures obvious.",
          "These structures show up often:",
          "\u2022 A number plus a result (\"3 changes that fixed my ...\")",
          "\u2022 A mistake (\"Stop doing this if you want ...\")",
          "\u2022 A before/after",
          "\u2022 A direct question to a specific person (\"If you're a coach with under 5K followers ...\")",
          "Write down the 5 structures that show up most among winners. That is your hook list. Reuse the structure, never the words.",
          "Hypothetical illustration: in the women-over-40 strength niche, you might find three winners that open with a mistake and two that open with a before/after. That tells you to test mistake hooks first.",
        ],
      },
      {
        heading: "Step 4: Find the gaps",
        paragraphs: [
          "Gaps are where you win. Look for three things:",
          "\u2022 Topics only one account covers. If nobody else touches it and it performs, there is room.",
          "\u2022 Unanswered questions in comments. Open the top posts and read the comments. Every \"how do I...\" with no reply is a post idea.",
          "\u2022 Formats nobody uses. If everyone posts reels and nobody posts carousels on a topic people save, that is an opening.",
          "Keep a list titled \"Questions people ask that nobody answers well\". It is the most valuable output of the whole exercise.",
          "Hypothetical illustration: five accounts post workout reels, but a top post has a comment asking how to adjust a lift for sore knees and nobody replied. That is a carousel or reel only you answer.",
        ],
      },
      {
        heading: "Step 5: Turn it into a 4-week plan",
        paragraphs: [
          "Choose 3 content pillars: topics you can speak about with real experience that tie to what you sell. Then fill a calendar. Each week, post once per pillar using a winning hook structure, plus one post from your gaps list. That is 4 posts a week and 16 posts over four weeks, each with a reason behind it.",
          "Review monthly. Repeat the analysis with fresh posts. Accounts and trends move.",
        ],
      },
      {
        heading: "What not to do",
        paragraphs: [
          "\u2022 Do not copy captions, scripts or visuals. It is weak strategy and it can be plagiarism.",
          "\u2022 Do not track 50 accounts. Past 10, you stop reading closely.",
          "\u2022 Do not judge by follower count. Judge by performance against each account's own average.",
          "\u2022 Do not treat public numbers as the full picture. You can see likes and comments, not reach, saves or conversions.",
        ],
      },
      {
        heading: "Doing it faster",
        paragraphs: [
          "The spreadsheet method works and costs nothing. If you would rather not log posts by hand, Oravini's competitor analysis pulls hooks, engagement patterns and content gaps for accounts in your niche, so you spend your hour deciding what to post. The free plan includes monthly AI credits to try it.",
        ],
      },
    ],
    faq: [
      {
        q: "How many competitors should I analyze?",
        a: "Five to ten. Fewer than five hides patterns. More than ten stops you reading closely.",
      },
      {
        q: "How often should I redo it?",
        a: "Monthly, with the newest 20 posts per account.",
      },
      {
        q: "Is it okay to use competitors' ideas?",
        a: "Study structure and angle. Write your own words, with your own story and proof.",
      },
      {
        q: "What if I have no competitors?",
        a: "You have adjacent accounts. Use creators who serve the same audience with a different offer.",
      },
      {
        q: "Can I do this without paid tools?",
        a: "Yes. A spreadsheet and an hour is enough. Tools only save time.",
      },
    ],
    related: [
      { href: "/competitor-analysis-for-creators", label: "Competitor content analysis for creators" },
      { href: "/ai-content-ideas-for-creators", label: "AI content ideas for creators" },
      { href: "/instagram-carousel-generator", label: "Instagram carousel generator" },
    ],
  },
  {
    slug: "instagram-carousel-structure-that-gets-saves",
    title: "The Instagram Carousel Structure That Gets Saved (Slide-by-Slide Template) | Oravini Blog",
    description:
      "A simple 8-slide carousel structure, slide by slide, with a hook checklist, size basics and mistakes to avoid.",
    h1: "The Instagram carousel structure that gets saved",
    datePublished: "2026-12-05",
    readingTime: "7 min read",
    intro:
      "A carousel gets saved when it teaches one useful thing completely and people want to come back to it. The structure I use is a hook slide that promises a specific result, one idea per slide, a proof or example slide, and a last slide with one clear next step. Eight slides is a good default. I make carousels for my own accounts and for creators I work with. This is the template I keep coming back to, and the reason each slide exists.",
    sections: [
      {
        heading: "The 8-slide structure",
        paragraphs: [
          "Slide 1, the hook. This slide decides whether people keep swiping. It must promise a specific result for a specific person. Weak: \"Content tips\". Better: \"5 hooks to use if your reels get under 500 views\". Use one short line, large text and high contrast.",
          "Slide 2, the problem. Describe your reader's situation so clearly they think \"that's me\". One or two sentences. Hypothetical example: \"You post every day, your reels get a few hundred views, and you can't tell what to change.\"",
          "Slides 3 to 6, one idea per slide. Give each slide a short heading and one to three lines. If a slide needs a paragraph, split it. Number the slides so people can see their progress.",
          "Slide 7, proof or example. Show something real: a before and after, a screenshot, or a result you can stand behind. This slide makes the rest believable.",
          "Slide 8, the next step. Ask for one action only: \"Save this\", \"Send it to a friend who needs it\", or \"Comment the word X and I'll send the template\". Pick one. When you ask for several things, people usually do none of them.",
        ],
      },
      {
        heading: "Size and design basics",
        paragraphs: [
          "\u2022 Use 1080 x 1350 pixels (4:5), or 1080 x 1440 (3:4) if you post directly in the app, since the profile grid shows tiles at 3:4. It takes up more of the feed than a square.",
          "\u2022 Make body text large enough to read on a phone without zooming. If you squint at your own slide, it is too small.",
          "\u2022 Use two fonts at most and two or three colours, the same on every slide.",
          "\u2022 Leave margins. Text near the edge can get cropped in grid view.",
          "\u2022 Put the main point in the top half. Interface elements can cover the bottom.",
        ],
      },
      {
        heading: "Writing the hook: a quick checklist",
        paragraphs: [
          "Check slide 1 against these before you publish:",
          "\u2022 Does it name who it is for?",
          "\u2022 Does it promise one specific result?",
          "\u2022 Can someone understand it in two seconds?",
          "\u2022 Would you stop scrolling for it?",
          "If any answer is no, rewrite it. Write five versions and pick the best one. These ten minutes are worth more than polishing the design.",
        ],
      },
      {
        heading: "Why saves matter, and what we do not know",
        paragraphs: [
          "A save tells you the content was useful enough to return to. That makes educational carousels a sensible bet for reaching people who may later buy from you. Instagram does not publish a formula for how it ranks posts, so treat any claim about exactly how saves affect reach as a guess. Test it on your own account and track your own results.",
        ],
      },
      {
        heading: "Mistakes that kill carousels",
        paragraphs: [
          "1. Too many ideas on one slide.",
          "2. A vague hook (\"Some thoughts on content\").",
          "3. Advice with no example.",
          "4. A cluttered last slide with three asks.",
          "5. A style that changes from slide to slide.",
          "6. Generic tips anyone could write. Add your own story, a number from your own work, or an honest mistake.",
        ],
      },
      {
        heading: "Making them faster",
        paragraphs: [
          "Once you have the structure, the slow part is writing the copy and laying out the slides. Oravini's carousel generator turns a topic into slide copy and a designed carousel you can edit and export. The free plan includes basic carousel generation. Edit the result so it sounds like you before you post.",
        ],
      },
    ],
    faq: [
      {
        q: "What size should an Instagram carousel be?",
        a: "Use 1080 x 1350 pixels (4:5), or 1080 x 1440 (3:4) when posting directly in the app. Both work well.",
      },
      {
        q: "How many slides should a carousel have?",
        a: "Eight is a good default. Use as many as the idea needs and no filler.",
      },
      {
        q: "What should the first slide say?",
        a: "Who it is for and the specific result it delivers.",
      },
      {
        q: "Can AI write my carousel?",
        a: "It can draft the copy and layout. Add your own examples and edit it so it sounds like you.",
      },
      {
        q: "How often should I post carousels?",
        a: "Post at a pace you can sustain. One strong carousel a week is better than five rushed ones.",
      },
    ],
    related: [
      { href: "/instagram-carousel-generator", label: "Instagram carousel generator" },
      { href: "/ai-content-ideas-for-creators", label: "AI content ideas for creators" },
      { href: "/blog/how-to-analyze-competitor-content-instagram", label: "How to analyze competitor content on Instagram" },
    ],
  },
  {
    slug: "what-is-a-vsl-and-when-to-use-one",
    title: "What Is a VSL? How Video Sales Letters Work and When to Use One | Oravini Blog",
    description:
      "A VSL is a sales pitch delivered as a video on a page. Learn the structure, when to use one instead of a webinar or sales page, and how to test it.",
    h1: "What is a VSL (video sales letter)?",
    datePublished: "2026-12-05",
    readingTime: "6 min read",
    intro:
      "A VSL, or video sales letter, is a sales pitch delivered as a video on a web page. The page usually has no other navigation and ends in a button to buy or book a call. It replaces or supports a long written sales page. Use one when your offer needs explaining, you have a clear story to tell and the price justifies a few minutes of attention.",
    sections: [
      {
        heading: "How a VSL page works",
        paragraphs: [
          "The page has three parts: a headline, the video and a call to action. The button often appears only after a set point in the video, so the viewer hears the pitch first. Some VSLs ask for an email address partway through. The page exists for one decision: watch, then act.",
        ],
      },
      {
        heading: "The structure of a good VSL",
        paragraphs: [
          "1. Hook (first 15 seconds): name the problem and who it is for.",
          "2. Story: show why you understand the problem. Your own experience beats generic claims.",
          "3. The idea: explain the approach you teach and why it works.",
          "4. Proof: use real client results, examples or a demonstration. Only use results you can document.",
          "5. The offer: say what they get, what it costs and what happens next.",
          "6. Risk and objections: state guarantee terms, but only if you truly offer a guarantee. Say who the offer is not for.",
          "7. Call to action: give one clear step and repeat it at the end.",
          "Length depends on price and complexity. A low-priced product might need a few minutes. A high-priced service often needs longer. Test two lengths against each other instead of guessing.",
        ],
      },
      {
        heading: "VSL vs webinar vs sales page",
        paragraphs: [
          "\u2022 VSL: shorter, one-way and the easiest to run on autopilot. Best when the offer is simple to explain and your traffic is cold.",
          "\u2022 Webinar: longer, teaches first and can include live questions. Best for higher-priced offers where trust takes time. An automated webinar is a recorded one that runs on a schedule.",
          "\u2022 Written sales page: best for people who prefer to skim and compare details. It works well alongside a VSL.",
          "Many businesses combine them: a VSL on the page, with text below for readers.",
        ],
      },
      {
        heading: "When a VSL is a bad idea",
        paragraphs: [
          "\u2022 You have no proof yet. A pitch without evidence is a weak pitch.",
          "\u2022 Your offer is hard to explain in a few minutes.",
          "\u2022 You have no traffic. A VSL converts attention. It does not create it.",
          "\u2022 You are not ready to track results. Without data you cannot improve it.",
        ],
      },
      {
        heading: "What to measure",
        paragraphs: [
          "\u2022 Play rate: how many visitors press play.",
          "\u2022 Watch-through: how far people watch, and where they drop off.",
          "\u2022 Click rate on the button.",
          "\u2022 Conversion to purchase or booked call.",
          "Drop-off points show you which part of the script to fix. A big drop in the first 30 seconds usually points to the hook. A big drop at the offer usually points to the price or how you frame it.",
          "Hypothetical example, with made-up numbers to show how to read the data, not benchmarks: say 1,000 people visit the page and 400 press play. If most of those 400 leave before the story ends, fix the hook and story before touching the offer. If most reach the offer and then leave, work on the offer.",
        ],
      },
      {
        heading: "Doing it in Oravini",
        paragraphs: [
          "Oravini's video marketing suite lets you deploy a VSL with a custom progress bar and gate an email opt-in at any timestamp. It shows watch-through analytics per video and lets you embed the video by link or iframe. It also hosts live and automated webinars with registration pages and reminders. Availability depends on your plan, so see pricing.",
        ],
      },
    ],
    faq: [
      { q: "What does VSL stand for?", a: "Video sales letter." },
      {
        q: "How long should a VSL be?",
        a: "As long as it takes to make the case for your price. Test two lengths.",
      },
      {
        q: "Do VSLs still work?",
        a: "Coaches, course creators and software companies use them. Results depend on offer, traffic and script, so measure your own.",
      },
      {
        q: "VSL or webinar?",
        a: "Use a VSL for simpler offers and cold traffic. Use a webinar for higher-priced offers that need trust.",
      },
      {
        q: "Do I need expensive equipment?",
        a: "No. Clear audio and a clear script matter more than camera quality.",
      },
    ],
    related: [
      { href: "/webinar-and-vsl-hosting", label: "Webinar and VSL hosting" },
      { href: "/blog/how-to-make-money-with-webinars", label: "How to make money with webinars" },
      { href: "/blog/how-to-structure-a-webinar-that-sells", label: "How to structure a webinar that sells" },
    ],
  },
];
