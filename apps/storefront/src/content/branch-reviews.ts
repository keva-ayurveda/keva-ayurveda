/*
 * Google reviews shown on each branch's own page (/locations/<slug>), keyed by the branch id in brand/branches.json.
 *
 * Copied on 28 Dec 2026 from the branch's Google Maps listing, from the reviews Google shows first ("most relevant").
 * The words are the reviewer's own, unedited; the name is the one on the review. `rating` and `count` are the
 * listing's figures that day: update them together with the reviews. Never write or reword a review here.
 */

export interface BranchReview {
  /** The reviewer's name as shown on Google. */
  name: string;
  /** Stars out of five. */
  stars: number;
  text: string;
}

export interface BranchReviews {
  /** The listing's average rating out of five, and how many ratings it had. */
  rating: number;
  count: number;
  reviews: BranchReview[];
}

export const branchReviews: Record<string, BranchReviews> = {
  "btm-layout": {
    rating: 4.3,
    count: 259,
    reviews: [
      {
        name: "Ravi N",
        stars: 5,
        text: "Took treatment for post viral joints pain. Completely satisfied with the holistic treatment provided. Dr. Krishna Kumar & Therapist Sachin were highly committed to patient care. Overall a very good experience",
      },
      {
        name: "yamuna prakash",
        stars: 5,
        text: "I am happy to share ,one of the best hospitality & treatment that was rendered by Keva,BTM team under the guidance of Dr. krishnakumar.\nGoing forward the treatment of Ayurveda & Naturopathy is really beneficial for age related lailments...Moreover cleanliness & prompt services are also commendable...\nThankyou Keva team",
      },
      {
        name: "Leena Jacob",
        stars: 5,
        text: "Doctor Deepika thoroughly checked my report and clearly explained the possibilities, steps of treatments. Girls who did the therapy was also very good.",
      },
    ],
  },
  "hsr-layout": {
    rating: 4.3,
    count: 164,
    reviews: [
      {
        name: "abhishek kumar",
        stars: 5,
        text: "The therapy and treatment experience at Keva Ayurveda has been truly outstanding. I underwent their 12-day Trikasandhigata Chikitsa program for sciatica and back pain—combining Kati Vasti, Marma Abhyanga, Elakizhi, and Njavara Kizhi—and the relief has been remarkable.\n\nThe therapists are well-trained, attentive, and maintain the right temperature, pressure, and hygiene throughout every session. If you are looking for authentic, result-oriented Ayurvedic therapies for spine and nerve issues, this center is top-notch.",
      },
      {
        name: "Isha Khan",
        stars: 5,
        text: "I had an very good experience with the keva Ayurveda. Doctor Krishna is very knowledgeable, gives very detail explanation about the treatment and cause. Very patient he listens the patient carefully. I took panchkarma treatment twice. It helps me alot in health.\nThe staff is very friendly and helpful. Always available for help and support on call, WhatsApp ..\nThanks for an amazing experience..",
      },
      {
        name: "Adv Nafeesa Nasrin",
        stars: 5,
        text: "I had a very good experience at Keva Ayurveda Hospital HSR Layout for my PCOD treatment. Dr. Vidya was very kind, friendly, and professional during the consultation. She listened patiently, understood my concerns, and explained the treatment and diet instructions clearly. The hospital staff were also supportive and caring. I am happy with the overall experience and would definitely recommend Keva Ayurveda Hospital, especially Dr. Vidya, to anyone looking for Ayurvedic treatment for PCOD. Thank you for the excellent care!",
      },
    ],
  },
  "indiranagar": {
    rating: 4.6,
    count: 304,
    reviews: [
      {
        name: "Harshitha G",
        stars: 5,
        text: "I had a very good experience at Keva Ayurveda with Dr. Deepika for my back pain. She was very kind, patient, and professional. Her guidance and treatment were helpful, and I felt comfortable throughout the process. Thank you, Dr. Deepika, for the care and support. Highly recommended!",
      },
      {
        name: "Sibenjhuli Dalabehera",
        stars: 5,
        text: "I consulted Dr. Deepika at Keva Ayurveda for weight management, and the experience has been fantastic. Her customized diet and treatment plan worked wonders for me.. Dr. Deepika is very professional, listens patiently, and explains the root cause of the issue clearly. The clinic is clean, hygienic, and well-maintained. The therapies are highly relaxing and effective. Strongly recommended for anyone looking for healthy, natural weight loss!",
      },
      {
        name: "Sheeba",
        stars: 5,
        text: "I had a wonderful massage experience at Keva Ayurveda. The therapist was professional and caring, and the massage was very relaxing. The clinic was clean and well-maintained. Thank you to the team for the excellent service. Highly recommended!",
      },
    ],
  },
  "marathahalli": {
    rating: 4.4,
    count: 177,
    reviews: [
      {
        name: "vineet samal",
        stars: 5,
        text: "I brought my mother to Keva Ayurveda for treatment, and our experience has been excellent. The doctors here are very knowledgeable and caring. All the staff members are cooperative, supportive, and very professional. The facilities provided are great — although stay arrangements are not available, everything else is well organized. My mother got significant relief from the therapies. Thanks to the entire team for their dedicated care.",
      },
      {
        name: "Divya Chunekar",
        stars: 5,
        text: "Very Hygienic and professional centre. The doctor and staff are very kind and polite.\nThe doctor is well experienced and she will listen to your concern and then explain to you your condition and the whole process we are going to follow.\nIf you are looking for Ayurvedic treatment and just go for it.",
      },
      {
        name: "Sivaselvam Narayanasamy",
        stars: 5,
        text: "I have been availing the services of Keva Ayurveda, BEML Layout, Bangalore for the past 8+ years, for body massage services. Their service is excellent, the staff are courteous and friendly, and their rates are fair. I am very pleased with the therapy sessions of masseur Jishnu.",
      },
    ],
  },
  "whitefield-itpl": {
    rating: 4.7,
    count: 263,
    reviews: [
      {
        name: "Nabaraj Goragain",
        stars: 5,
        text: "I had a very good experience at Keva Ayurveda for my back pain treatment. Dr. Geethika was very kind, friendly, and professional. She listened patiently to my concerns and explained the treatment properly. Her approach and guidance made me feel comfortable and confident throughout the treatment.The staff were also supportive, and the overall experience was very good. Thank you, Dr. Geethika, and the entire Keva Ayurveda team for your care and support. Highly recommended!",
      },
      {
        name: "Mony Chaudhary",
        stars: 5,
        text: "I recently underwent Panchakarma treatment at Keva Ayurveda, Whitefield, under the care of Dr. Geetika Thakur. Dr. Geetika was extremely friendly, patient, and approachable. She explained the entire process in detail and patiently clarified all my doubts. Throughout the treatment, she was easily reachable over the phone and WhatsApp whenever I had any concerns.\n\nThe massage and therapies provided at the center were outstanding. The staff is very polite, humble, and attentive, and they patiently listen to and address all your queries. The appointment booking and follow-ups were also handled promptly and professionally.\n\nI truly loved my overall experience at Keva Ayurveda and was very happy with the entire procedure and care provided. I look forward to visiting the center again for my next Panchakarma treatment. Highly recommended!",
      },
      {
        name: "Triparna kar",
        stars: 5,
        text: "doctor Geetika is very friendly and caring. Other doctors had told me to do surgery, but now I am much better with the Ayurvedic treatment. Appreciate the care with which the treatment is done, and feeling more positive about my recovery.",
      },
    ],
  },
  "jp-nagar": {
    rating: 4.8,
    count: 91,
    reviews: [
      {
        name: "praveen pandit",
        stars: 5,
        text: "I highly recommend Keva Ayurveda Center for anyone looking for authentic ayurvedic treatments. We recently went for an abhyanga therapy session, and the therapists, Omkar and Irshana, were exceptionally skilled. The center has a wonderful ambience and very clean washrooms. Plus, the pricing is highly reasonable for the quality of service provided",
      },
      {
        name: "AGhighs",
        stars: 5,
        text: "I m very thankful to Dr Rekha for guiding n treating me mainly for my hypothyroidism n weight issue\nUnder her guidence I have lost weight my blood reports have improved on all parameters\nI would recommend this centre n the doctor for any kind of health issue\nShe is very knowledgeable n handles every case with personal improvement\n\nCentre manager Sridevi is very courteous n a warm n welcoming\nIrshana my therapist was very good\nWell trained  at al treatments n good at massages\nAmala was temporary therapist .. equally good",
      },
      {
        name: "Prasanna Kumar",
        stars: 4,
        text: "I came to Keva Ayurveda for a body massage and shirodhara, the massuer Mithun (a very young boy) has done great job and know his work very well.  The doctor also very friendly and answered all the questions.  The facility is clean, and worth of every rupee.  When I checked the competitors, this outlets percentage lower then them.  I thank the staff for the wonderful experience they peovided to me.  I will come back again for sure.",
      },
    ],
  },
  "hesarghatta": {
    rating: 5.0,
    count: 251,
    reviews: [
      {
        name: "Sunil Kumar",
        stars: 5,
        text: "As a wheelchair user, I had an amazing experience here. First of all, the place is completely wheelchair friendly, and the staff were excellent throughout my visit.\n\nI had a full body massage and sauna session, and it felt incredibly relaxing. The staff were very professional, kind, and caring. They assisted me with everything — from helping me get into the sauna room to supporting me during the shower.\n\nWhat truly stood out was their compassion and willingness to help. They even assisted in lifting me safely from the car to the wheelchair and back again. Their support made me feel comfortable, respected, and genuinely cared for.\n\nHighly recommended for both the service and the accessibility.",
      },
      {
        name: "Shruthi Raju",
        stars: 5,
        text: "I had an excellent experience at this clinic. The doctors were highly professional, knowledgeable, and took time to listen to all my concerns with patience and care. The treatments and the therapist were well experienced. The clinic was also well organised and maintained a welcoming environment. I truly appreciate the quality of care and attention I received. I do see a very good improvement in my health condition. Highly recommended!",
      },
    ],
  },
  "nagpur": {
    rating: 5.0,
    count: 25,
    reviews: [
      {
        name: "Krutal Akare",
        stars: 5,
        text: "I had a wonderful experience at Keva Ayurveda! I underwent both skin and hair treatments, and I am genuinely very happy with the results. I noticed a great improvement in my skin and hair.\n\nThe treatments were excellent, and the staff was very polite, supportive, and professional. They provided proper guidance and took great care throughout the process.\n\nI am truly satisfied with my overall experience. I would highly recommend Keva Ayurveda to anyone looking for effective Ayurvedic skin and hair care treatments.\n\nThank you, Keva Ayurveda, for the amazing experience! ❤️✨",
      },
      {
        name: "Dushant",
        stars: 5,
        text: "Truly exceptional treatment...Good quality care and service...All these with affordable prices too.... Highly recommend Keva Ayurveda for your treatments.",
      },
      {
        name: "Minal Dudhalkar",
        stars: 5,
        text: "Good hospital with friendly staff, proper patient care, and a clean environment. Highly recommended!",
      },
    ],
  },
};
