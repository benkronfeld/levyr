/**
 * Seymour's saved Dashboard chats. The answers are written by hand and must agree
 * with the other fixtures.
 */

import { chatTitle } from "@/lib/chat/history";

import type { DemoChat } from "../types";

/** Newest first, which is the order the sidebar shows. */
const CHATS: [question: string, answer: string][][] = [
  [
    [
      "Which replies do I still need to answer?",
      "Two replies are unread:\n\n1. Jonah Feld (Vercel) offered 20 minutes later this week.\n2. Theo Novak (Hex) asked for your resume and a couple of times that work.\n\nAdam Whitfield and Leila Haddad also asked what kind of work you are hoping to do, so check that you answered them.",
    ],
    [
      "Draft an answer to Theo",
      "Subject: Re: CS student interested in Hex\n\nHi Theo,\n\nThanks for getting back to me. My resume is attached. I could do Tuesday or Thursday after 2pm Eastern, and I am happy to work around your schedule.\n\nI would love to hear how your team splits design and front-end work.\n\nThanks,\nSeymour",
    ],
  ],
  [
    [
      "Who do I know in New York?",
      "Your saved contacts in New York include:\n\n- Maya Okafor, University Recruiter at Ramp (summer internship, high priority)\n- Amara Diallo, Product Manager at Ramp (referral, high priority)\n- Leila Haddad, Engineering Manager at Ramp\n- Priya Raman, Software Engineer at Modal\n- Daniel Reyes, Engineering Manager at Warp\n\nRafael Costa at Warp has no email. Your goal for Rafael says to ask Maya for an intro.",
    ],
  ],
  [
    [
      "Suggest five mentors from my contacts",
      "From your saved contacts:\n\n1. Adam Whitfield, Vercel: a software engineer and Lehigh alum.\n2. Ruth Abernathy, career coach in Bethlehem: helps students land first engineering internships.\n3. Grace Tran, Notion: a recent Lehigh graduate who ran the same search.\n4. Clara Jensen, Notion: advises students on choosing a first internship.\n5. Daniel Reyes, Warp: reviews student resumes.",
    ],
  ],
  [
    [
      "Draft a follow-up email to Maya Okafor",
      "Subject: Re: CS student interested in Ramp\n\nHi Maya,\n\nFollowing up on my note. Since then I added calendar export to my course scheduling app, which was the most requested feature.\n\nIf it would help, I can send a short demo. A pointer to the right person would help too.\n\nThanks,\nSeymour",
    ],
  ],
  [
    [
      "Which of my companies are close to Lehigh?",
      "Your Near campus list has Ramp, Gopuff, Warp and Modal. Gopuff, in Philadelphia, is the closest and is tagged Near Lehigh. The other three are in New York.",
    ],
    [
      "Who should I ask at Ramp?",
      "Start with Amara Diallo, a Lehigh alum who has offered to refer students with strong projects. Maya Okafor handles student recruiting, and Leila Haddad manages an engineering team.",
    ],
  ],
];

export function chatFixtures(): DemoChat[] {
  return CHATS.map((exchanges, index) => ({
    id: `c0000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    title: chatTitle(exchanges[0][0]),
    turns: exchanges.flatMap(([question, answer]) => [
      { role: "user" as const, content: question },
      { role: "assistant" as const, content: answer },
    ]),
  }));
}
