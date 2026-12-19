/**
 * Speciality pages (kevaayurveda.com). Copy taken from the original site; one entry per speciality.
 * Each page lives at /<slug> (the route group does not add "specialities" to the URL).
 * Generated from the original pages; edit here to change wording.
 */
export type SpecialitySection = {
  heading: string;
  paragraphs: string[];
  items: string[];
  /** overview only: one question per paragraph */
  questions?: string[];
  /** overview only: which paragraph the bullet list belongs to */
  itemsAt?: number;
  /** shown as a table under the heading (a column per `head` entry); an empty cell is left blank */
  table?: { head: string[]; rows: string[][] };
};
export type SpecialityPage = {
  slug: string;
  title: string;
  subtitle: string;
  image: string;
  videos: string[];
  sections: SpecialitySection[];
  /** picture cards shown after the questions (piles: the three treatments) */
  cards?: { title: string; image: string }[];
};

export const specialityPages: SpecialityPage[] = [
  {
    slug: "weight-management",
    title: "Weight Management",
    subtitle: "Best Ayurveda treatment for Weight Loss In Bangalore, India",
    image: "/specialities/weight-management-v2.webp",
    videos: ["byJk__ekSm8"],
    sections: [
      {
        heading: "",
        questions: ["Why does excess weight affect health?", "How does Keva Ayurveda help with weight loss?", "Who treats weight management patients?", "What makes the personalised approach different?"],
        paragraphs: ["The prevalence of high-fat dietary habits coupled with a lack of physical activity contributes to the accumulation of excessive adipose tissue within the body’s various systems. Weight gain is frequently correlated with conditions such as irregular appetite, hypertension, thyroid disorders, Polycystic Ovary Syndrome (PCOD), diabetes mellitus, and numerous other metabolic imbalances.", "Keva Ayurveda offers a holistic approach that integrates tailored Panchakarma therapies with a specifically designed nutritional plan to facilitate the mobilization of fat, reduce serum cholesterol levels, enhance joint flexibility, strengthen musculature, and rejuvenate the body. A significant outcome of these interventions is the attainment and maintenance of a healthy body weight.", "Dr Deepika, Chief Medical Officer & Dr Geetika, Senior Ayurveda Consultant at Keva Ayurveda and their team are witnessing positive outcomes in the management of weight loss and other metabolic conditions through Ayurveda. The success stories from treating patients with weight gain, PCOD, thyroid issues, diabetes, hypertension, and other conditions are truly encouraging. Keva Ayurveda has won Best Weight Loss Centre in Karnataka at the Xcel Research Awards in Bangalore.", "The personalized approach at Keva Ayurveda, with carefully planned therapies like Vamana, Virechana, Basthy, Yoga, and Acupuncture, Diet and Lifestyle modifications highlights the commitment towards individual well-being. Tailoring the specific treatment plan to each patient’s unique health status and needs underscores the dedication to providing the best possible care. It’s great to note that these treatments are considered among the best Ayurvedic approaches for weight loss."],
        items: [],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: [],
        items: ["A thorough consultation with our experienced medical practitioners.", "The potential recommendation of diagnostic tests, such as Lipid Profile and Thyroid Profile, contingent upon an individual's medical history.", "The prescription of therapeutic procedures, including Panchakarma, Udwarthana, Choorna kizhi, and Vasthy, as deemed appropriate for the specific condition.", "The provision of Ayurvedic medicinal prescriptions.", "Guidance and counseling on yoga practices and dietary regimens."],
      },
      {
        heading: "What are the benefits?",
        paragraphs: ["For those interested in learning more about Keva Ayurveda’s approach to weight management and to read the positive reviews and successful patient stories available on platforms such as YouTube, Practo, and Google serve as valuable resources."],
        items: ["Reduction in body weight", "Decrease in body circumference", "Improvement in metabolic functions", "Enhancement of digestive processes", "Restoration of joint mobility", "Lowering of unfavorable cholesterol levels, among other advantages"],
      },
    ],
  },
  {
    slug: "spine-joint-care",
    title: "Spine & Joint Care",
    subtitle: "Best Ayurveda treatment for Back Pain, Neck Pain in Bangalore, India",
    image: "/specialities/spine-joint-care-v2.webp",
    videos: ["jcO96xELiww", "c0y1Uev1wz4"],
    sections: [
      {
        heading: "",
        questions: ["Which conditions does the Joint Care Program treat?", "What therapies are used for spine and joint care?", "Who leads spine and joint care?", "Which pain conditions are treated?", "What does the Ayurvedic care include?"],
        itemsAt: 4,
        paragraphs: ["Keva Ayurveda’s effectiveness in spine and joint care is recognized worldwide. Our specialized Joint Care Program is a comprehensive health plan that utilizes the full potential of Ayurvedic treatments to address various conditions, including low back pain, spondylitis, slipped disc, sciatica, arthritis, osteoarthritis, sports injuries, and more.", "The specialized therapies within this program are designed to reduce inflammation, release muscle spasms in the affected areas, strengthen the tissues supporting the spine, and nourish the joints by improving circulation. A typical treatment cycle, lasting four to six weeks, may include Choornaswedam, Patrapotalaswedam, Pichu, Pizichil, Katibasthi, Greevabasthi, Kashaya Basthy, Matravasthy, Virechanam, and other appropriate therapies.", "Dr Krishna Kumar Founder & CEO, along with our Chief Medical Officer, Dr. Deepika, and our Senior Ayurveda Consultant, Dr. Geetika have been effectively treating a wide range of musculoskeletal conditions.", "Our expertise encompasses common issues such as back pain, neck pain, shoulder pain, knee pain, and ankle pain. Furthermore, we have seen positive results in managing more complex conditions including spondylitis, slipped disc, sciatica, arthritis, osteoarthritis, and various sports injuries. We are committed to providing effective Ayurvedic treatments to help our patients find relief and improve their quality of life.", "Keva Ayurveda offers comprehensive Ayurvedic care designed to address your health concerns. Our approach includes:"],
        items: ["Personalized Consultation: You will have the opportunity to consult with our experienced Ayurvedic doctors who will assess your condition and recommend the appropriate course of action.", "Diagnostic Evaluation: Depending on your specific ailment, our doctors may advise certain tests, such as radiology and blood tests, to gain a deeper understanding of your health status.", "Holistic Treatment Plan", "Ayurvedic Medications & Treatments: Prescribed based on your individual needs and constitution.", "Yoga & Diet Counseling: Guidance on therapeutic yoga practices and dietary adjustments to support your healing and overall well-being.", "Follow-up Care: Monthly follow-up consultations to monitor your progress and make any necessary adjustments to your treatment plan."],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: [],
        items: ["Consultation with our doctors", "Tests such as radiology and blood tests may be advised depending on the type of ailment.", "Treatments Plan", "Prescription - Ayurvedic medications.", "Yoga & diet counselling", "Monthly follow ups to review your condition post treatment."],
      },
      {
        heading: "What are the benefits?",
        paragraphs: ["Keva Ayurveda believes in a holistic approach to health and well-being and is committed to providing you with personalized care to help you achieve optimal health.", "You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Spine and Joint Care management."],
        items: ["Reduction in inflammation and pain", "Release of muscle spasms", "Improved blood circulation", "Increased joint mobility", "Strengthens the supportive tissue around the joints", "Nourishes the joints"],
      },
    ],
  },
  {
    slug: "panchakarma-treatment",
    title: "Panchakarma Treatment",
    subtitle: "Best Ayurveda Panchakarma Treatment in bangalore and India",
    image: "/specialities/panchakarma-treatment-v2.webp",
    videos: ["PCbVs9v3O0Y"],
    sections: [
      {
        heading: "",
        questions: ["What is Panchakarma?", "Who can benefit from Panchakarma?", "Who leads the Panchakarma treatments?"],
        paragraphs: ["Panchakarma, meaning “five actions,” is a comprehensive system designed to eliminate deep-seated impurities and stress from the body. This therapeutic approach involves a series of five primary treatments: Vamana (therapeutic emesis), Virechanam (therapeutic purgation), Vasthy (therapeutic enema), Nasyam (nasal administration of medicine), and Raktamokshana (bloodletting). The specific combination of these therapies is carefully tailored based on an individual’s unique symptoms and health condition.", "What makes Panchakarma truly remarkable is its applicability to both healthy individuals and those seeking treatment for specific ailments. In healthy individuals, undergoing Panchakarma can have significant preventive, restorative, and rejuvenating effects on the body. For those with existing health concerns, it serves as a powerful tool to address the root cause of disease and promote healing.", "Dr. Krishna Kumar, Founder & CEO at Keva Ayurveda along with Chief Medical Officer, Dr. Deepika and Senior Ayurveda Consultant, Dr. Geetika and team have been diligently creating personalized Panchakarma treatments for all our patients based on their specific conditions and have observed remarkable outcomes in patient care and treatment effectiveness."],
        items: [],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: [],
        items: ["A thorough consultation with our experienced doctors.", "Blood tests, which may be recommended based on your initial assessment.", "A personalized treatment plan designed to meet your specific needs.", "Dietary counseling to support your detoxification and rejuvenation process.", "Monthly follow-up consultations to monitor your progress and well-being after the treatment."],
      },
      {
        heading: "What are the benefits?",
        paragraphs: ["We believe that Panchakarma can be a valuable step towards improved health and well-being. If you’re interested in learning more about how Panchakarma can benefit you.", "You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Panchakarma.", "For personalized consultation and to begin your journey towards better health, please contact us today at +91 8050080058"],
        items: ["Effective detoxification of the body", "Significant improvement in digestion and metabolism", "Improves digestion & metabolism", "Regulation of cholesterol levels", "Enhancement of liver health"],
      },
    ],
  },
  {
    slug: "skin-care",
    title: "Skin Care",
    subtitle: "Best Ayurveda Treatment for Psoriasis, Eczema,Acne In Bangalore, India",
    image: "/specialities/skin-care-v2.webp",
    videos: ["0jzD988aVTs", "953B320kc38"],
    sections: [
      {
        heading: "",
        questions: ["Why does skin need consistent care?", "Who treats skin conditions at Keva Ayurveda?", "How long is a standard skin treatment cycle?"],
        paragraphs: ["The key to youthful and beautiful skin lies in the healthy circulation of vital fluids and the efficient elimination of waste. In today’s environment, factors like pollution, toxins, increased sun exposure due to a thinning ozone layer, and stress can negatively impact the skin, leading to dullness and a lack of vitality. Therefore, consistent skin care is crucial for maintaining healthy skin. Our specialized programme effectively addresses various skin conditions, including Acne, Eczema, Urticaria, and Psoriasis.", "Keva Ayurveda’s Chief Medical Officer, Dr. Deepika, Senior Ayurveda Consultant, Dr. Geetika, and team have achieved remarkable success in treating a diverse spectrum of skin conditions through personalized Ayurveda treatments, tailored Ayurvedic medicines, and comprehensive diet and lifestyle modifications, we have witnessed excellent outcomes in patients dealing with issues such as Acne, Eczema, Urticaria, Psoriasis, Allergies, Dry Skin, Oily Skin, and numerous other dermatological concerns.", "A standard treatment cycle of 4 to 6 weeks incorporates traditional Ayurvedic therapies such as Vamana, Virechana, Kashayadhara, Nasya and Mukhalepanam, among others, tailored to your specific needs."],
        items: [],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: [],
        items: ["Personalized consultation with our experienced Ayurvedic doctors.", "Customized treatment plan designed for your unique skin type and concerns.", "Prescription of authentic Ayurvedic medicines.", "Comprehensive diet counselling to support skin health from within.", "Monthly follow-up sessions to monitor your progress and provide guidance after the treatment."],
      },
      {
        heading: "What are the benefits?",
        paragraphs: ["You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Skin Care Management.", "We believe in a holistic approach to skin health, combining the power of Ayurveda with personalized care to help you achieve a radiant and healthy complexion, contact us TODAY at +91 8050080058"],
        items: ["Significant reduction in acne and blemishes.", "Improvement in overall skin tone and texture.", "Alleviation of itching and rashes.", "Deep nourishment of the skin.", "Effective management of skin conditions like Eczema, Psoriasis, Urticaria, and allergies."],
      },
    ],
  },
  {
    slug: "insomnia-stress-management",
    title: "Insomnia & Stress Management",
    subtitle: "Best Ayurveda treatment for Insomnia and Stress in Bangalore , India",
    image: "/specialities/insomnia-stress-management-v2.webp",
    videos: ["eict85wm3rk"],
    sections: [
      {
        heading: "",
        questions: ["Why is Ayurveda useful for insomnia and stress?", "How do the therapies help sleep and stress?", "Who guides the insomnia and stress treatment?", "How long is the treatment cycle?"],
        paragraphs: ["In today’s fast-paced world, stress and strain have become common challenges. Ayurveda offers a holistic and natural approach to address insomnia and stress effectively.", "Our specialized Ayurvedic therapies work on a physical level to soothe tense nerves and aching muscles, promoting better sleep and reducing stress. These therapies are also recognized for their potential to alleviate neurological conditions such as anxiety and depression.The primary goal of our treatments is to naturally improve melatonin levels, which plays a crucial role in fostering healthy sleep patterns.", "Keva Ayurveda has been successfully treating patients under the guidance of Dr Krishna, Dr Deepika and Dr geetika using a comprehensive approach that integrates Ayurveda, yoga, naturopathy, and lifestyle adjustments.", "A standard treatment cycle, typically lasting 6-8 weeks, may include a combination of rejuvenating therapies such as Shirodhara, Abhyangam, Shiroabhyangam, Najavarakizhi, Pizichil, Takradhara, Virechana, and Nasya and many more"],
        items: [],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: [],
        items: ["Personalized consultation with our experienced Ayurvedic doctors", "A tailored treatment plan to suit your individual needs", "Prescription of authentic Ayurvedic medicines", "Dietary counseling to support your well-being", "Monthly follow-up consultations to monitor your progress after the treatment cycle"],
      },
      {
        heading: "What are the benefits?",
        paragraphs: ["You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Insomnia & Stress management.", "We invite you to explore how our Ayurvedic treatments can help you achieve greater well-being and a more balanced life. Please feel free to contact us to learn more or to schedule a consultation or call +91 8050080058"],
        items: ["Improves Sleep pattern", "Significant reduction in stress levels", "Natural detoxification of the body", "Rejuvenation of both body and mind", "Enhanced concentration and memory", "Soothing relief for muscle aches and nerve tension"],
      },
    ],
  },
  {
    slug: "cholesterol-management",
    title: "Cholesterol Management",
    subtitle: "Best Ayurveda treatment for Cholesterol in Bangalore, India",
    image: "/specialities/cholesterol-management-v2.webp",
    videos: ["NVUMb0sp07c", "pSUETnYzX3U"],
    sections: [
      {
        heading: "",
        questions: ["Why does high cholesterol matter?", "What does a Lipid Profile test measure?", "How does Keva Ayurveda manage cholesterol?", "What is the comprehensive cholesterol approach?"],
        itemsAt: 1,
        paragraphs: ["Maintaining healthy cholesterol levels is crucial for overall well-being, as high cholesterol is a significant risk factor for heart disease and stroke. It’s generally recommended to have your cholesterol levels checked every five years once you reach the age of 25. Furthermore, it becomes even more important to monitor these levels more frequently after the ages of 35 and 45 to proactively rule out any potential health concerns.", "The standard blood test for monitoring cholesterol levels is called a Lipid Profile. This test provides a detailed breakdown of different types of fats in your blood, including:", "Keva Ayurveda has developed SOP under the guidance of Dr Krishna, Dr Deepika and Dr Geetika to manage cholesterol levels naturally. This comprehensive approach integrates Ayurveda, Yoga, Naturopathy, and personalized diet and lifestyle modifications. These are customized to individual needs based on thorough reports. To effectively track progress, relevant tests are repeated on a quarterly basis.", "At Keva Ayurveda, we offer a comprehensive approach to managing cholesterol, which includes:"],
        items: ["LDL (Low-Density Lipoprotein): Often referred to as “bad cholesterol,” high levels of LDL can accumulate on the walls of your arteries, increasing your risk of heart disease. Lower LDL levels are desirable for better heart health.", "HDL (High-Density Lipoprotein): Known as “good cholesterol,” HDL helps remove LDL from the arteries.", "Triglycerides: These are another type of fat in the blood. When you consume excess sugar, alcohol, and calories, your body converts them into triglycerides for storage.", "Total Cholesterol: This is the overall measure of all cholesterol and other fats in your blood."],
      },
      {
        heading: "Which tests are included in the lipid profile?",
        paragraphs: [],
        items: ["LDL or Low-density lipoprotein or Bad Cholesterol", "HDL or High-density lipoprotein or Good Cholesterol", "Triglycerides - Excess sugar, Alcohol, calories are converted into Triglycerides and stored in our body.", "LDL Cholesterol: These usually build on the walls of the arteries and increase the chances of heart disease.", "Lower LDL will result in lower chances of heart disease."],
      },
      {
        heading: "What are the LDL values?",
        paragraphs: [],
        items: [],
        table: {
          head: ["LDL Cholesterol", "Category"],
          rows: [
            ["Less Than 100", "Optimal"],
            ["100-129", "Near Optimal/ above Optimal"],
            ["130-159", "Borderline"],
            ["160-189", "High"],
            ["190 and Above", "Very High"],
          ],
        },
      },
      {
        heading: "What does the consultation include?",
        paragraphs: [],
        items: ["Consultation with our experienced doctors.", "A preliminary Lipid Profile test to assess your current cholesterol levels.", "A personalized treatment plan tailored to your needs.", "Supportive yoga and diet counseling.", "Internal medicines for a period of 3 months.", "A follow-up Lipid Profile test after 3 months to evaluate the progress."],
      },
      {
        heading: "What are the benefits?",
        paragraphs: ["You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Cholesterol management.", "Taking proactive steps to monitor and manage your cholesterol can significantly contribute to a healthier life. Please feel free to reach out if you have any questions or would like to schedule a consultation or call us on +91 8050080058"],
        items: ["Regulation of cholesterol levels within 3 months.", "Improved digestion.", "Body detoxification.", "Assistance in reducing unhealthy fat.", "Enhanced metabolism."],
      },
    ],
  },
  {
    slug: "infertility-management",
    title: "Infertility Management",
    subtitle: "Best Ayurveda treatment for Infertility in Bangalore & Best Ayurveda Infertility Specialist in Bangalore, India",
    image: "/specialities/infertility-management-v2.webp",
    videos: ["uFBJsv_pvVY"],
    sections: [
      {
        heading: "",
        questions: ["What is infertility?", "What factors affect fertility?", "Who treats infertility at Keva Ayurveda?", "What awards has Keva Ayurveda received for infertility?", "Which infertility conditions are treated?", "Which therapies are used for infertility?"],
        paragraphs: ["Infertility is understood as the inability to achieve conception. The World Health Organization defines infertility as a disease of the reproductive system, characterized by the failure to establish a clinical pregnancy after twelve months or more of regular, unprotected sexual intercourse.", "Various factors, including age, stress, smoking, alcohol consumption, reduced metabolic rate, and low hormonal levels, can affect sexual well-being, potentially leading to conditions such as premature ejaculation and decreased libido. Research indicates that while some instances of infertility arise from female health conditions, others are attributed to sperm disorders or currently undetermined factors. Statistical data suggests that approximately 20% of infertility cases are linked to male health issues, whereas 40% to 50% are related to female health issues. In roughly 30% to 40% of cases, infertility is associated with health issues affecting both the male and female partners.", "Dr. Krishna Kumar S, Founder and CEO of Keva Ayurveda and his team of Dr Deepika, Dr Geetika and has been passionately treating infertility since 201 and have successfully helped over 1200+ patients on their journey to parenthood through the holistic principles of Ayurveda.", "Dr. Krishna is recognized as the Best Ayurveda Doctor for infertility in Bangalore and recently Keva Ayurveda was honored with The Best Ayurvedic Infertility Hospital at the India Achievers Awards in Bangalore. Dr Deepika was also conferred with Best Ayurveda Infertility specialist at the SIWAA awards.", "Individuals facing a range of challenges visit Keva Ayurveda for conditions such as low AMH, low sperm count, abnormal sperm morphology, reduced motility and vitality, infertility arising from illnesses or injuries, lifestyle-related infertility, ovulation disorders like PCOD and hypothalamic dysfunction, thyroid disorders, obesity, damaged or blocked fallopian tubes, endometriosis and uterine or cervical issues like fibroids.", "At Keva Ayurveda personalized therapies are planned such as Vamana, Virechana, Basthy, Uttara Basthy, Yoga, and Acupuncture. These treatments are thoughtfully planned and tailored to each individual’s unique condition. The specific treatment plan is customized for every patient, considering their particular health status and needs. These treatments are considered to be the Best Ayurveda Treatment for infertility."],
        items: [],
      },
      {
        heading: "What are the general causes of infertility?",
        paragraphs: [],
        items: ["Age", "Smoking", "Alcohol Consumption", "Being Obese or Overweight", "Mental Stress", "Diabetes", "Sedentary Lifestyle", "Infertility can be categorized into Male Infertility & Female Infertility"],
      },
      {
        heading: "What causes male and female infertility?",
        paragraphs: [],
        items: [],
        table: {
          head: ["Male infertility", "Female infertility"],
          rows: [
            ["Low Sperm Count", "Ovulation Disorders like PCOD, Hypothalamic dysfunction,etc"],
            ["Abnormal sperm", "Thyroid Disorders"],
            ["Less Motility & Vitality", "Obesity"],
            ["Illnesses or injuries", "Damage to fallopian tubes"],
            ["Lifestyle disorders", "Endometriosis"],
            ["", "Uterine or cervical causes like fibroids, etc"],
          ],
        },
      },
      {
        heading: "How is infertility diagnosed?",
        paragraphs: ["At Keva Ayurveda treatments such as Panchakarma / Detoxification, Virechana, Vamana, Vajikarna basthy, internal medications and Yoga chikitsa along with diet modifications can help a couple to increase the chances of conception."],
        items: ["Tests for Males: Semen Analysis, Blood Test, USG.", "Tests for Females: Blood test, Hysterosalpingography, Laparoscopy, Thyroid function test, Pelvic ultrasound."],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: [],
        items: ["* Doctor Consultations: We begin with a thorough consultation with our experienced Ayurvedic doctors.", "* Comprehensive Investigations:: Before starting any treatment, we conduct necessary investigations for both male and female patients to understand their individual conditions.", "Personalized Treatment Plan:: Our treatment plans typically involve Ayurvedic medications prescribed for 14-16 weeks, along with tailored diet and lifestyle modifications.", "* Regular Follow-ups:: We schedule monthly follow-up sessions to monitor your progress and review your condition post-treatment.", "* Comparative Investigations:: At the end of the treatment period, investigations will be repeated to assess the effectiveness of the therapy and compare the results."],
      },
      {
        heading: "What are the benefits for men?",
        paragraphs: ["in males"],
        items: ["Improves Sperm count", "Treat erectile problems", "Improves motility", "Improves sperm quality.", "Increase vitality & vigor", "Rejuvenates body and mind."],
      },
      {
        heading: "What are the benefits for women?",
        paragraphs: ["in females", "We believe in a holistic approach to health and well-being, and our Ayurvedic treatments are designed to provide natural and sustainable solutions.", "You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Infertility management."],
        items: ["Effectively reduce cysts", "Balance Harmones in the body.", "Improve the quality of ovum thereby increasing the chances of conception", "Helps reduce and maintain a healthy weight.", "Reduce the size of fibroids, among other benefits"],
      },
    ],
  },
  {
    slug: "hair-care",
    title: "Hair Care",
    subtitle: "Best Ayurveda treatment for Hairfall in Bangalore , India",
    image: "/specialities/hair-care-v2.webp",
    videos: ["953B320kc38"],
    sections: [
      {
        heading: "",
        questions: ["What causes hair fall?", "What is the hair care approach?", "Who leads hair care at Keva Ayurveda?", "What therapies are used and how long do they take?"],
        paragraphs: ["Hairfall affects individuals, both men and women. It can be triggered by a variety of factors, including environmental pollution, water quality, and underlying health conditions such as iron deficiency, thyroid disorders, micronutrient deficiencies, dandruff, and PCOS, potentially leading to conditions like alopecia areata or totalis.", "Our treatment approach focuses on reducing hair thinning, enhancing scalp health, and restoring your hair’s healthy texture and volume. We believe that an accurate diagnosis of the underlying cause of your hair fall, followed by a well-structured treatment plan, is key to achieving positive results.", "With 14 years of dedicated experience from Dr Deepika and Dr geetika’s team have achieved remarkable results in addressing hair fall and enhancing hair quality for numerous patients. The development of a Standard Operating Procedure (SOP) to improve hair quality, drawing upon your extensive 12-14 years of collective experience, is a valuable contribution to Keva Ayurveda’s practice.", "Our therapies, which may include Virechana, Nasyam Shirodhara, and Talapodichil and many other therapies are typically administered over a period of 4 to 8 weeks."],
        items: [],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: [],
        items: ["Consultation with our experienced Ayurvedic doctors.", "Investigations, which may be recommended based on your individual assessment.", "A personalized treatment plan tailored to your specific needs.", "Prescription of effective Ayurvedic medicines.", "Dietary guidance to support hair health.", "Regular monthly follow-up consultations to monitor your progress post-treatment."],
      },
      {
        heading: "What are the benefits?",
        paragraphs: ["You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Hair Care management.", "We are dedicated to helping you regain healthy and vibrant hair. Please feel free to reach out to schedule a consultation or learn more about our hair fall treatments."],
        items: ["Reduction in hair fall.", "Strengthening of hair roots.", "Prevention of premature graying.", "Stimulation of hair follicle growth.", "Effective management of dandruff and other scalp conditions."],
      },
    ],
  },
  {
    slug: "paralysis-management",
    title: "Paralysis Management",
    subtitle: "Best Ayurveda treatment for Paralysis in Bangalore, India",
    image: "/specialities/paralysis-management-v2.webp",
    videos: ["ILl1mZaqmO4"],
    sections: [
      {
        heading: "",
        questions: ["What is paralysis?", "What has Keva Ayurveda achieved in paralysis care?", "What role do Yoga and Naturopathy play?", "Which treatments support recovery?"],
        paragraphs: ["Paralysis means loss of sensory and motor function in one or more limbs. This condition can be caused by events such as a haemorrhage or thrombus in the brain, or due to an injury. Individuals experiencing paralysis may notice a gradual decrease in muscle tone, and sometimes cognitive and speech disturbances may also be present. In such cases, prompt treatment is crucial for a faster recovery.", "For the past 14 years, Keva Ayurveda has been providing treatments for paralysis patients worldwide and has observed significant success in managing paralysis symptoms. Our treatments are carefully structured under the supervision of our Panchakarma specialists, Dr. Krishna, Dr. Deepika, and Dr. Geetika, along with our team of experienced therapists.", "We have found that Ayurveda, Yoga, and Naturopathy play a crucial role in the long-term management of these symptoms. Our Yoga and Naturopathy specialist, Dr. Akkamahadevi, has been instrumental in this aspect of patient care.", "Ayurvedic treatments like Virechana, Dhanyamaladhara, Najavara Kizghi, Nasyam, Shirodhara, Lepam, Basti and many more can aid in the gradual recovery process. Additionally, internal medicines taken consistently over time can help in the restoration of motor and sensory functions."],
        items: [],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: ["You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Paralysis Management", "We invite you to explore how our Ayurvedic treatments can help you achieve greater well-being and a more balanced life. Please feel free to contact us to learn more or to schedule a consultation or call +91 8050080058"],
        items: ["Consultation with our experienced doctors.", "Investigations, which may be recommended if necessary.", "A personalized treatment plan tailored to your specific condition.", "Prescription of Ayurvedic medicines.", "Dietary counselling to support your recovery.", "Monthly follow-up appointments to monitor your progress after treatment."],
      },
    ],
  },
  {
    slug: "parkinson-management",
    title: "Parkinson Management",
    subtitle: "Best Ayurveda treatment for Parkinson in Bangalore, India",
    image: "/specialities/parkinson-management-v2.webp",
    videos: ["7v1JvqYP2yM"],
    sections: [
      {
        heading: "",
        questions: ["What is Parkinson’s in Ayurveda?", "How does Ayurveda treat Parkinson’s symptoms?", "What makes Keva Ayurveda’s Panchakarma centre different?", "Who treats Parkinson’s patients?"],
        paragraphs: ["Kampa Vata or Parkinson, which in Ayurveda corresponds to the neurodegenerative disorder characterized by a decrease in dopamine production in the brain. This deficiency leads to symptoms such as tremors, stiffness, changes in gait, slowness of movement, and balance issues.", "Ayurveda classifies this condition under Vata Roga and identifies the aforementioned symptoms as Kampa Vata. Ayurvedic treatments such as Virechana, Shirodhara, and Basti are beneficial in normalizing the aggravated Vata dosha and alleviating the associated symptoms. Additionally, internal medications are typically prescribed over an extended period to reduce tremors, stiffness, and depression, as well as to improve memory and cognitive functions.", "Keva Ayurveda is proud to be India’s first NABH-certified Panchakarma center. We offer exceptional Ayurvedic treatments for Parkinson’s disease, complemented by Yoga, Naturopathy, and Acupuncture.", "Our dedicated team of highly qualified and experienced Ayurveda doctors, including Dr. Krishna Kumar, Dr. Deepika, Dr. Geetika, and Dr. Akkamahadevi, work tirelessly to improve the quality of life for our patients."],
        items: [],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: ["You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Parkinson Management", "Please feel free to reach out if you have any questions or would like to schedule a consultation."],
        items: ["Consultation: Thorough consultation with our experienced Ayurvedic doctors.", "Investigations:Diagnostic tests may be recommended if necessary for a comprehensive evaluation.", "Personalized Treatment Plan: Tailored to your specific condition and needs.", "Ayurvedic Medicines: Prescription of classical and proprietary Ayurvedic formulations.", "Dietary Guidance:Comprehensive diet and lifestyle recommendations.", "Follow-up: Regular monthly follow-up sessions to monitor your progress post-treatment."],
      },
    ],
  },
  {
    slug: "women-care",
    title: "Women Care",
    subtitle: "Best Ayurveda treatment for Women in Bangalore, India",
    image: "/specialities/women-care-v2.webp",
    videos: ["byJk__ekSm8"],
    sections: [
      {
        heading: "",
        questions: ["What health challenges do women face?", "Which women’s conditions are treated?", "What support is available for pregnancy and family planning?", "Who guides women’s care?", "How is treatment planned?", "What is the care environment like?"],
        paragraphs: ["At Keva Ayurveda, we recognize the vital role women play as caregivers and nurturers. It’s also crucial for women to prioritize their own health and well-being. Like men, women face a range of health challenges, and we are dedicated to providing comprehensive Ayurvedic treatments tailored to their unique needs, from adolescence through menopause and beyond.", "We offer specialized care for conditions specific to women, such as irregular menstrual cycles, polycystic ovaries, leucorrhea, premenstrual syndrome (PMS), endometriosis, and menopausal syndrome. Additionally, we provide effective Ayurvedic management for conditions that women are often more susceptible to, including osteoporosis, diabetes, osteoarthritis, rheumatoid arthritis, obesity, urinary tract infections, depression, and irritable bowel syndrome (IBS).", "For those planning a family, Keva Ayurveda offers authentic Ayurvedic treatments for infertility, pre-conception care, as well as comprehensive support during the ante-natal and post-natal periods. Our treatments incorporate traditional Ayurvedic therapies such as Vamana, Virechana, Basti, Lekhana Basti, Pichu, Yoni prakshalana, Nasyam, Yoni Pichu, and Shirodhara. Treatment durations typically range from 12 to 14 weeks.", "Dr Krishna, Dr Deepika and Dr Geetika have been continuously working to enhance the quality of life for women of all ages. It’s commendable how thoughtfully you’ve planned and developed Standard Operating Procedures (SOPs) for various women’s health treatments.", "Planning treatments based on blood test investigations to determine the most suitable course of action, including medicine, diet, and lifestyle modifications, demonstrates a thorough and patient-centric approach.", "At Keva Ayurveda, our philosophy is to deliver optimal healthcare in a supportive environment. Our experienced staff and the positive atmosphere at our centers are dedicated to ensuring your journey back to health is pleasant and effective."],
        items: [],
      },
      {
        heading: "What does the consultation include?",
        paragraphs: ["You can find reviews and successful patient stories on platforms like YouTube, Practo, and Google for authentication about Keva Ayurveda’s approach towards Women care.", "We invite you to experience the benefits of authentic Ayurveda at Keva Ayurveda. Please feel free to contact us to learn more or to schedule a consultation."],
        items: ["Consultation with our experienced Ayurvedic doctors.", "Guidance on necessary investigations, if required.", "A personalized treatment plan designed for your specific needs.", "Prescription of authentic Ayurvedic medicines.", "Detailed diet counseling to support your treatment.", "Monthly follow-up consultations to monitor your progress post-treatment."],
      },
    ],
  },
  {
    slug: "piles-ayurveda-treatment",
    title: "Piles Treatment",
    subtitle: "Best Ayurveda Treatment for Piles, Fissure and Fistula in Bangalore !",
    image: "/specialities/piles-ayurveda-treatment-v2.webp",
    videos: [],
    sections: [
      {
        heading: "Why choose Kshara Sutra treatment?",
        paragraphs: [],
        items: ["Minimal invasive day care procedure", "Faster Recovery", "No complication like anal incontinence and anal stenosis", "Cost effective"],
      },
    ],
    cards: [
      { title: "Piles Treatment", image: "/specialities/piles/piles.jpg" },
      { title: "Fissure Treatment", image: "/specialities/piles/fissure.jpg" },
      { title: "Fistula Treatment", image: "/specialities/piles/fistula.jpg" },
    ],
  },
];

export function getSpeciality(slug: string) {
  return specialityPages.find((s) => s.slug === slug);
}
