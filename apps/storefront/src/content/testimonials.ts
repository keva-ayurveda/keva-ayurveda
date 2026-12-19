/*
 * Healing stories: patient testimonials by speciality, word for word from kevaayurveda.com/testimonials
 * (the original page's tabs, in its order). `source` is where the review was posted, when the original says.
 * Add a story to its speciality's `stories`; a new speciality needs a `slug` (its page is /testimonials/<slug>).
 */
export type HealingStory = { text: string; name: string; source?: "Practo" | "Google" | "Lybrate" };
export type HealingStoryGroup = {
  slug: string;
  title: string;
  /** The speciality's own page, where there is one. */
  href?: string;
  stories: HealingStory[];
};

/** The note the original page prints above the stories. */
export const healingStoriesNote = "All the testimonials listed are real and can be verified on Practo, Lybrate or Google.";

export const healingStories: HealingStoryGroup[] = [
  {
    slug: "weight-management",
    title: "Weight Management",
    href: "/weight-management",
    stories: [
      { name: "Sibenjhuli", source: "Practo", text: "I consulted Dr. Deepika at Keva Ayurveda for weight management, and the experience has been fantastic. Her customized diet and treatment plan worked wonders for me.. Dr. Deepika is very professional, listens patiently, and explains the root cause of the issue clearly. The clinic is clean, hygienic, and well-maintained. The therapies are highly relaxing and effective. Strongly recommended for anyone looking for healthy, natural weight loss!" },
      { name: "Lakshmi Devi", source: "Google", text: "I recommend HSR Keva Ayurveda, their panchakarma treatment for weight loss is very effective. Dr. Deepika is excellent, explains in detail how Panchakarma eliminates toxins , boosts metabolism and how weight loss can be achieved.\nThanks to Babita and Rajeswari for effective coordination, timely appointments and therapeutic massages." },
      { name: "Priyanka Das Gupta", source: "Google", text: "I am very happy with doctor Deepika and her advices. The massages and the medication are absolutely what i needed. It helped me to reduce my weight and i would definitely continue the massages" },
      { name: "AB A", source: "Google", text: "Consulting Dr. Geetika for my Panchakarma treatment was a game-changer. Her patience in explaining the root cause of my weight issues and her continuous, step-by-step guidance gave me the confidence to complete the program. Thanks to her constant encouragement and expert approach, I successfully lost stubborn weight and feel on track toward a healthier lifestyle. Truly grateful for her support! I also would like to extend my thanks to Revathi and Jinisha for their support in a timely manner." },
      { name: "MADHAVI PADHI", source: "Google", text: "I honestly recommend keva Ayurveda. I am visiting to HSR branch. Dr. Deepika mam is very friendly and caring with patients. Gives enough time and listen our health issues, symptoms and suggest excellent treatment plan. I consulted her for diabetic issues, she suggested me detoxification and sugar reversal program. With effective ayurvedic kashayams, ayurvedic massages I lost 9 kgs of weight within 2 months. Now my sugar levels also under control. The patient cordinator Babitha mam is very supportive and friendly. Guides patients about medicines, treatment slots, doctor appointment timings. The senior Therapist Rajeswari is very polite, friendly and makes patients comfortable. Therapy facilities are good and hygiene." },
      { name: "Sanchita Kumari", text: "Weight Loss treatment at keva is good. I lost 6kgs in just 12 days I cant believe it and I feel so lite after the process. Awesome results with Ayurveda." },
      { name: "Verified Patient", source: "Practo", text: "I and my mom came from UAE for the treatment for weight loss after doing all the research about this hospital 😉 we took a course of 12days as we did not have much time to spend in India.. My mom lost 6.5kgs n I lost 5.5kgs in these 12 days.. Doctor is very patient to understand our concerns n accordingly she planned.. We are very happy with the treatment.. I will definitely come back n take more therapies soon.. Thanks keva and Dr Deepika" },
    ],
  },
  {
    slug: "spine-joint-care",
    title: "Spine & Joint Care",
    href: "/spine-joint-care",
    stories: [
      { name: "Verified Patient", source: "Practo", text: "Dr. Krishna at Keva Ayurveda deserves special appreciation for his exceptional medical expertise and patient-centric approach. His ability to accurately diagnose and design a personalized treatment plan for my father’s post-stroke condition made a remarkable difference. He explains every step of the therapy with clarity, ensuring complete trust and confidence throughout the recovery journey. Truly, Dr. Krishna’s professionalism has set a benchmark for holistic care at Keva Ayurveda." },
      { name: "Dileep Sharma", source: "Practo", text: "I visited Keva Ayurveda for my back pain and consulted Dr. Deepika. She understood my concern well and explained the treatment clearly. The treatment was comfortable, and I gradually felt improvement in my back pain. The staff were friendly and caring, and the overall experience was very good. Thank you, Dr. Deepika and Keva Ayurveda, for the excellent care." },
      { name: "Manju Agrawal & Gopal Agrawal", source: "Google", text: "I had been suffering from back pain for a long time, and after consulting Dr. Geethika Thakur at Keva Ayurveda, I finally found relief. The treatment was well planned, and the doctor explained everything with great care and patience. The staff was supportive, and the overall experience was excellent. I highly recommend Dr. Geethika Thakur and Keva Ayurveda to anyone looking for effective treatment for back pain And knee pain." },
      { name: "Vimal", source: "Practo", text: "Dr Deepika dealt with lower pack pain in very professional manner. Medicines and massage therapy were very helpful and the pain also reduces within two to three days. Staffs were very supportive and friendly. Thank you keva team. Bhanumathi" },
      { name: "Verified Patient", source: "Practo", text: "I had been suffering from lower back pain for quite some time, and I am truly grateful to Dr. Geetika for her excellent care and treatment. She patiently listened to my concerns, explained the root cause of my problem, and provided an effective Ayurvedic treatment plan. Her approach was professional, compassionate, and focused on long-term healing rather than just temporary relief." },
      { name: "Verified Patient", source: "Practo", text: "I was suffering from back pain caused by disc bulge on the spine for about 4 months. Other treatments did not yield me much relief from the pain. I decided to shift to ayurveda and selected Keva. Dr Deepika at Keva diagnosed me and prescribed me a course of massage therapy alongwith medicines, that started to show positive effects from the 3rd day of commencement of the treatment, and slowly it kept on improving my condition. Its been a month now and my pain has decreased to just 20% of what i was suffering from, and i feel much better. Thanks to Dr Deepika for explaining and treating it right. I would definitely recommend Keva Ayurveda to anyone." },
    ],
  },
  {
    slug: "skin-care",
    title: "Skin Care",
    href: "/skin-care",
    stories: [
      { name: "Jublee Patnaik", source: "Google", text: "I wanted to share my heartfelt gratitude for the excellent treatment I received from Dr. Krisha Kumar for my chronic skin issues at Keva Ayurveda. Within just 12 days of treatment, I am feeling significantly better, and I couldn't be more pleased.Dr. Krishna Kumar's expertise and care have made a huge difference in my skin health. Thank you for your dedication and service. I highly recommend Keva Ayurveda to anyone seeking natural and effective solutions." },
      { name: "Raanan Mandanna", source: "Google", text: "I visited Dr.Deepika for Panchakarma treatment due to persistent skin rashes .The personalized therapy and Ayurvedic medicines provided great relief and visible important.The doctor 's guidance and care were truly commendable.I highly recommend this treatment for skin and detox issues." },
      { name: "Mrs.Laiza Neethesh", source: "Practo", text: "The appointment was well organised and we didn’t have to wait too long for a Saturday appointment. The surrounding is very serene unusual for a place just behind silk board. Dr Krishna Kumar was a good listener to my 15 year history of scalp psoriasis and suggested a detox treatment which is feasible for a working professional like me. Seamlessly explained what to add on to my lifestyle and the nature of treatment with an assurance of being cured which Ive not heard from any practice of medicine before. For my son, a course of blood purification tonic and a face pack coupled with lifestyle changes was prescribed for his acne issue. There was no compulsion or a sales pitch in the Doctors appointment. We need more such genuine practitioners like him!!" },
      { name: "Verified Patient", source: "Practo", text: "I wanted to share my heartfelt gratitude for the excellent treatment I received from Dr. Krishna Kumar for my chronic skin issues at Keva Ayurveda. Within just 12 days of treatment, I am feeling significantly better, and I couldn't be more pleased. Dr. Krishna Kumar's expertise and care have made a huge difference in my skin health. Thank you for your dedication and service. I highly recommend Keva Ayurveda to anyone seeking natural and effective solutions" },
      { name: "Krishna Sumanth", source: "Google", text: "My mother suffered with urticaria(skin rashes) initially we have visited allopathy and they have given steroids for one more nth and due to that her body was obsessed with water and later visited here and we have consulted Dr. Deepika and she has suggested panchakarma treatment and later followed by natural medicines and now my mother is normal again..I recommend here" },
      { name: "Anbarasan S", source: "Google", text: "I have itchy skin and rashes all over the body.This was very disturbing in my daily routine.I feel difficulty to go to office.I never tried Ayurvedic medicine but now my belief on Ayurveda has become more stronger. Dr.Geetika is treating me for my skin.There is much improvement. I know it will take time to cure completely as this a long years back issues. But with her medicine and daily routine brought many changes in my life and I feel more healthy now.Skin issues is 90% better and I am.still on medication.Thank you Dr.Geetika." },
    ],
  },
  {
    slug: "hair-care",
    title: "Hair Care",
    href: "/hair-care",
    stories: [
      { name: "Ram Kailash", source: "Practo", text: "Namaste, I took treatment for my hair infection from Dr.Geetika. I was suffering with hair infection from a long time.Taken allopathic medicine but relief was not there.Then someone suggested me to take Ayurveda treatment.I got keva Ayurveda near by and then took treatment from Dr.Geetika. She is very polite and understanding.With her treatment my infection is almost gone and over all body immunity improved.I recommend keva Ayurveda and Dr.Geetika for this." },
      { name: "Nireeksha", source: "Google", text: "I consulted Dr. Deepika at Keva Ayurveda for severe hair fall. Her Ayurvedic treatment and lifestyle advice helped reduce my hair fall and improved hair growth. She explains the treatment very clearly and patiently. I am very happy with the results." },
      { name: "Padmanathan Paddu", source: "Google", text: "I got excellent treatment for hair fall problem at keva ayurveda.Overall I am highly satisfied with both experience and treatment. I would definitely recommend keva ayurveda to my friends." },
      { name: "KUSUMA G", source: "Google", text: "We had a wonderful experience with Dr. Deepika and Dr. Krishna at Keva Ayurveda, HSR Layout. I consulted Dr. Deepika for hair fall, skin care, and sleep issues, and her treatment plan—which included oral tablets and Ayurvedic massages—was incredibly effective and brought noticeable improvements. I also took my son to Dr. Krishna for his seasonal allergic cold, especially during the rainy and winter months. The treatment helped him significantly and made a real difference in managing his symptoms.Highly recommend Keva Ayurveda for their professional care and holistic approach to healing." },
      { name: "Vanaja Mudireddy", text: "My hair texture has improved and hair thinning has reduced. Satisfied with the doctor and the treatment. I recommend them for hair treatment." },
      { name: "Verified Patient", source: "Practo", text: "Best treatment for hair fall dandruff and grey hair... Highly recommend... Herbal treatment with no side effects." },
    ],
  },
  {
    slug: "panchakarma",
    title: "Panchakarma",
    href: "/panchakarma-treatment",
    stories: [
      { name: "PREETI ASOKAN", source: "Google", text: "I recently completed my Panchakarma treatment at Keva Ayurveda. The experience was excellent. The team was punctual every day, and the massage sessions were very good.Dr. Krishna guided the treatment well and explained everything clearly. The clinic sent timely reminders for appointments, so there was no hassle at any stage. I felt much lighter and refreshed after completing the treatment. I would definitely recommend Keva Ayurveda for anyone considering Panchakarma." },
      { name: "Verified Patient", source: "Practo", text: "After 12 days treatment like 4 days tablets, 4 days herbal Ghee and last 4 days oil and kashaya massage. After that no itching all over my body. Last day Dr. Deepika suggested to take some herbal oil in for motions. Full body detoxified. After that Iam feeling very light. My body has become feather 🪶 type feeling. 200% I recommend Dr. Deepika.Thank you madam" },
      { name: "Lavanya Lavi", source: "Google", text: "I had a very good experience with Keva Ayurveda. Dr Geetika Ma'am were patient, listened carefully to my health concerns, and explained the treatment clearly. The staff was supportive and the overall consultation experience was comfortable. I have gone through Panchakarma treatment ,thought out the journey Dr and staff were taking care well and supporting . I appreciate the care, guidance, and professionalism provided by the doctor and team. Highly recommended for anyone looking for Ayurvedic treatment" },
      { name: "Renuka Prasad", source: "Google", text: "On behalf of my wife Kusuma,\nI had been suffering from severe bloating and gastric issues for the past six months. I consulted Dr. Deepika at Keva Ayurvedic Center, HSR Layout, and she recommended a 15-day Panchakarma treatment.\nThe treatment worked wonderfully for me. Within three weeks of completing it, I experienced significant improvement and am now completely cured. After struggling with this condition for so long, the relief I feel is truly incredible.I would like to express my heartfelt gratitude to Dr. Deepika for her expertise, care, and support throughout the treatment. A sincere thank you to her and the entire team at Keva Ayurvedic Center for helping me regain my health and well-being." },
      { name: "Verified Patient", source: "Practo", text: "Dr. Deepika was extremely friendly and was great in diagnosis of my health condition. Noticed considerable improvement in 12 days of detoxification. She had a lot of patience in explaining my health condition to me, advised on diet and also a detailed explanation of the medication. I strongly recommend her. Now on long term medication for my condition and hope to see further improvement soon. Thanks" },
      { name: "Shivani Shiva", text: "This is my first review on an Ayurveda hospital and I am proud to say that India needs such Ayurvedic treatments which are so effective without any side effects.. I got to know about Keva Ayurveda through one of my friend and then consulted Dr Deepika for PCOD..I know that PCOD is a lifestyle disorder and yes changing my lifestyle as she suggested with Panchakarma for PCOD and medicines I see that my cycles got regular and I lost weight as well.." },
    ],
  },
  {
    slug: "cholesterol-management",
    title: "Cholesterol Management",
    href: "/cholesterol-management",
    stories: [
      { name: "Samir Kumar Sah", source: "Google", text: "I would surely recommend Dr. Deepika from Keva Ayurveda. She is very friendly and\npatient. I consulted her for my high cholesterol management and elevated liver\nenzymes ( SGPT and SGOT). Belive me I got it under control in just 42days. I have been\nalways health concisous. Making healthy food choices and doing regular yoga. Even\nthen I had above condition. It was mainly due to my weekend party with friends which\nincluded oily outside food and ofcourse alcohol. I am non-smoker. My cholesterols and\nliver enzymes were high since three years. Dr. Deepika suggested me to go for 12day\npanchkarma treatment followed by 1month ayurvedic medication. She also advised\nme on my lifestyle changes which used to break on weekends. I continued my morning\nYoga. And followed strict non-oily food and stopped weekend alcohol with friends.\nBelieve me in just 42days (12 day panchkarma + 30day medication), my cholesterol\nand liver enzymes became normal. I am happy that I din't have to resort to those\nlifelong allopathic medicines which does more harm in long run." },
      { name: "Vivek Gulavani", text: "I am taking treatment for Lipid profile management. So far treatment has been excellent. After 12 days of panchkarma I am feeling very energetic. Dr Krishna Kumar is very experienced, explains things in detail. The treatment is ongoing and I hope at the end it will manage my lipid profile. I allready see some signs of improvement overall." },
      { name: "Emmanuel Ebenezer", source: "Google", text: "I’ve been taking the Keva Ayurvedic meditation and consultation for my high Cholesterol levels and had seen considerable reduction in the Triglycerides levels and improvement of good cholesterol. The results are seen after the subsequent tests. Extremely beneficial and I am Thankful to Dr. Krishnan and the clinic staffs. Wishing a healthier lifestyle for everyone. God Bless!" },
      { name: "Anushka Dutta", text: "My Cholesterol levels, Liver enzymes were elevated with fatty liver. I consulted Dr Deepika at Keva Ayurveda and he suggested me for some Panchakarma treatments. I underwent that treatment for 12 days amd then he prescribed some medicines for 3 moitnhs. I saw that my cholesterol and liver enzymes were drastically reduced and I lost weight too. Thanks Dr Deepika" },
      { name: "Mohana Priya", text: "My mom consulted Dr. Krishna in April 2019 for high cholesterol levels,he suggested panchakarma treatment followed by medicines for 3 months.To her surprise her cholesterol levels are not high anymore when she repeated the test after 3 months.My mom is very much satisfied with the treatment.Her overall experience at keva was great.. Thank you Dr. Krishna" },
    ],
  },
  {
    slug: "infertility-management",
    title: "Infertility Management",
    href: "/infertility-management",
    stories: [
      { name: "Verified Patient", source: "Practo", text: "I consulted Dr. Krishna Kumar for a Grade I left varicocele that showed up on my ultrasound. He explained the condition clearly, put me at ease about how mild it was, and guided me through the right treatment approach without rushing into anything invasive. Follow-up scans later showed real improvement, the dilated veins that were flagged earlier were no longer seen. Very satisfied with the care and the outcome. Highly recommend for anyone dealing with a similar issue." },
      { name: "Verified Patient", source: "Practo", text: "Very polite and knowledgeable doctor. She helped me with understanding the daily routines which caused my pcod. The medicines were really and the panchkarma healed me within a month. I have been regularly visiting Dr Deepika for almost a year even though my condition has healed as the dry massage and ayurvedic medicines prescribed by her have really improved my quality of life. I have not taken any allopathic medicine for even cough and cold since a year. Also, shoutout to the clinic staff who are also super-helpful." },
      { name: "Verified Patient", source: "Practo", text: "I consulted the doctor to treat issues with conceiving our second child. Dr Krishna helped me understand the real root cause of the issue and treated it as a whole . As a result of it , I conceived in the next 3 months post treatment . He listened to my concerns and helped me gain confidence. I’m truly grateful to his treatment." },
      { name: "Jineesha Jine", source: "Google", text: "Dr deepika treated My PCOD problem with great care and patience. She listened to all my concerns,explained everything clearly and suggested a treatment that really helped improve my health.very friendly supportive, And knowledgeable Doctor.i will recommend keva ayurveda for pcod problem and dr deepika. Thank you Keva Ayurveda." },
      { name: "Palak Patel", text: "Dr. Deepika helped me a lot with planning my pregnancy. She was always there to answer all my queries on time. Medicines worked really well. I could feel my hormones getting back on track and my period got regular." },
      { name: "Verified Patient", source: "Practo", text: "After 5years of marriage, we almost lost all hopes with 3 failures IUI and an IVF. Doctors wrote unexplainable case of infertility in our file. One of my friends suggested trying Ayurvedic treatment and we came to know about Dr. Krishna (Keva Ayurveda). From the very first day, he was very much positive about this case. One rule… follow the medication and change of lifestyle and food habits. Dr. Krishna said it may take 6 months to get the result and we got the good news by the 6th month of medication. Anyone who is going through this bad phase of life, I would definitely suggest to go with Ayurveda instead of IUI or IVF, or any modern treatment. Infertility treatment in India or abroad will suck every penny from you and has a lot of side effects. For us Krishna became Krishna. Thank you, Dr. Krishna." },
    ],
  },
  {
    slug: "insomnia-stress",
    title: "Insomnia & Stress",
    href: "/insomnia-stress-management",
    stories: [
      { name: "Verified Patient", source: "Practo", text: "Mom was an anxiety patient since 5 years. She did detox at Btm Keva and post 1.5 months of medications , her anxiety kevels have come down. On time appointment, very good Dr, well maintained and beautiful place. Mom loves to visit Btm branch, place itself is soothing. Kudos to Keva Team." },
      { name: "Tejas", text: "Dr Krishna is very good in finding and treating the common root cause of the all Problems I was facing with my weak body and mind. I am just 26 yrs old software engineer, but I was looking very much older than that, with low physical stamina, weak nervous system, poor concentration, poor social interaction, worst performance at office. Lack of interest in life. Dr krishna started treatment with giving \"Shodhana chikitsa\" to remove all the accumulated toxins in my body and mind. Then he just gave 30 days of pure herbal rasayana chikitsa. Today I have regained all my lost vitality,strength, stamina,concentration, cheerfulness in life. What else I want !!! Thanks to Dr Krishna Kumar, for listening,understanding,consoling and treating me with great patience. And he is the first doctor who told me not to worry about the treatment cost. He first wants his patients to become healthy and happy." },
      { name: "Tanushka Riya", text: "I visit Dr. Deepika in hsr layout branch. I was suffering from depression and pcod also. Dr. deepika explained the issue very well and step by step she work on my issue and help me to come out from my depression and currently I m taking medicine for pcod. I recommend Dr. Deepika to all." },
    ],
  },
  {
    slug: "general",
    title: "General",
    stories: [
      { name: "Verified Patient", source: "Practo", text: "I did Panchkarma for the third time after six years from Keva. Like the last two time, this time also the service was excellent. Jaiteesh was my therapist who did an excellent job in conducting all the therapies." },
      { name: "VAMSHI KRISHNA K", source: "Google", text: "I had an excellent experience at Keva ayurveda! The staff was incredibly knowledgeable, caring, and professional. The Ayurvedic treatments were tailored to my needs and delivered remarkable results. I felt rejuvenated and noticed significant improvements in my health. The serene ambiance and holistic approach made every visit truly special. Highly recommend this clinic to anyone seeking authentic Ayurvedic care!" },
      { name: "Vaishali Patil", source: "Google", text: "Had a great experience with Keva Ayurveda. Visited for my mother's treatment (vatta issue) and she is feeling quite good after the treatment . We opted-in for 12 days treatment plan along with stay. Dr. Deepika and Dr. Akkamahadevi are professional doctors. Management is very supportive. Dr. Akshaya used to follow-up on daily basis. Therapists are experienced. Would recommend this place for ayurvedic massage and treatment." },
      { name: "Bhavya Rangaramanujan", text: "I've been going to Keva BTM for a few abhyanga (full body massage) sessions now and they have really helped with overall physical and even mental health. Theertha is a really good masseuse and healer, and if you're doing the session first thing in the morning, her bubbly energy is a real bonus and pick-me-up! Definitely recommended." },
      { name: "Pradyumna S", text: "My experience with Keva Ayurveda was really good. Had seen some reviews in Google, I was sceptical about visiting them. Response given by them to each review was authentic I felt. When I consulted the doctor , I was prescribed some treatment and they nobody forced me to undergo treatment. I checked at other places about the treatment cost and lastly I took treatment at Keva Ayurveda itself. I underwent treatment for several back pain . I am better by 90% within 6weeks . Pricing was reasonable and especially they are professional in what they do. I strongly recommend keva ayurveda to all." },
      { name: "Jyoti Chadda", text: "Beauty treatments at Keva are very good. They use all natural herbal products so I have no chemicals on my face anymore." },
    ],
  },
];

export const healingStoryGroup = (slug: string) => healingStories.find((g) => g.slug === slug);
