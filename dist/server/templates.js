import { formatDayOffsetLabel, formatSlotLabel } from './dates.js';
function tonePrefix(tone, lang) {
    if (tone === 'formal') {
        if (lang === 'hi')
            return 'नमस्ते';
        if (lang === 'ta')
            return 'வணக்கம்';
        return 'Hello';
    }
    if (tone === 'casual') {
        if (lang === 'hi')
            return 'हाय';
        if (lang === 'ta')
            return 'வணக்கம்';
        return 'Hey';
    }
    if (tone === 'concise') {
        if (lang === 'hi')
            return 'नमस्ते';
        if (lang === 'ta')
            return 'வணக்கம்';
        return 'Hi';
    }
    if (lang === 'hi')
        return 'नमस्ते';
    if (lang === 'ta')
        return 'வணக்கம்';
    return 'Hi';
}
export function buildGreeting(params) {
    const hi = tonePrefix(params.tone, params.lang);
    const { brand, awb, customerFirstName: name, codAmount, reasonCode, lang } = params;
    if (lang === 'hi') {
        switch (reasonCode) {
            case 'ADDRESS_ISSUE':
                return `${hi} ${name}! आपका ${brand} ऑर्डर (${awb}) पते की समस्या के कारण डिलीवर नहीं हो सका। कृपया सही पूरा पता (मकान नंबर), लैंडमार्क और 6-अंकों का पिनकोड साझा करें ताकि हम इसे दोबारा भेज सकें। (रोकने के लिए STOP लिखें)`;
            case 'COD_NOT_READY':
                return `${hi} ${name}! आपका ${brand} ऑर्डर (${awb}, ₹${codAmount} COD) डिलीवर नहीं हो सका क्योंकि नकद राशि तैयार नहीं थी। क्या मैं आपको ऑनलाइन (UPI/कार्ड) प्रीपेड भुगतान लिंक भेज दूँ, या किसी और समय डिलीवरी रीशेड्यूल करूँ? (रोकने के लिए STOP लिखें)`;
            case 'CUSTOMER_REFUSED':
                return `${hi} ${name}! डिलीवरी टीम ने नोट किया कि आपका ${brand} ऑर्डर (${awb}) स्वीकार नहीं किया गया। क्या आप इसे दोबारा डिलीवर करवाना चाहते हैं या वापस (RTO) कर दें? (रोकने के लिए STOP लिखें)`;
            case 'FUTURE_DELIVERY_REQUESTED':
                return `${hi} ${name}! आपका ${brand} ऑर्डर (${awb}) आपके अनुरोध के अनुसार रोक लिया गया है। कृपया बताएँ आप किस दिन (आज से 3 दिन के अंदर, रविवार छोड़कर) और किस समय (सुबह/दोपहर/शाम) डिलीवरी चाहते हैं? (रोकने के लिए STOP लिखें)`;
            default:
                return `${hi} ${name}! हम आपके ${brand} ऑर्डर (${awb}) की डिलीवरी का प्रयास कर रहे थे लेकिन आपसे संपर्क नहीं हो सका। क्या आपको अभी भी यह ऑर्डर चाहिए? कृपया अपना पसंदीदा दिन (आज से 3 दिन के भीतर) और समय (सुबह/दोपहर/शाम) बताएँ। (रोकने के लिए STOP लिखें)`;
        }
    }
    if (lang === 'ta') {
        switch (reasonCode) {
            case 'ADDRESS_ISSUE':
                return `${hi} ${name}! உங்கள் ${brand} ஆர்டர் (${awb}) முகவரி சிக்கலால் டெலிவரி செய்ய முடியவில்லை. சரியான முழு முகவரி (வீட்டு எண்), அடையாள இடம் (landmark) மற்றும் 6 இலக்க பின்கோடை அனுப்பவும். (நிறுத்த STOP என அனுப்பவும்)`;
            case 'COD_NOT_READY':
                return `${hi} ${name}! உங்கள் ${brand} ஆர்டர் (${awb}, ₹${codAmount} COD) பணம் தயாராக இல்லாததால் டெலிவரி செய்ய முடியவில்லை. ஆன்லைன் (UPI/கார்டு) பேமெண்ட் இணைப்பை அனுப்பவா, அல்லது வேறு நேரத்தில் டெலிவரி செய்யவா? (நிறுத்த STOP என அனுப்பவும்)`;
            case 'CUSTOMER_REFUSED':
                return `${hi} ${name}! உங்கள் ${brand} ஆர்டர் (${awb}) பெறப்படவில்லை எனத் தகவல் உள்ளது. மீண்டும் டெலிவரி செய்ய வேண்டுமா அல்லது ஆர்டரை திருப்பி அனுப்ப (RTO) வேண்டுமா? (நிறுத்த STOP என அனுப்பவும்)`;
            case 'FUTURE_DELIVERY_REQUESTED':
                return `${hi} ${name}! உங்கள் ${brand} ஆர்டர் (${awb}) உங்கள் வேண்டுகோளின்படி நிறுத்தி வைக்கப்பட்டுள்ளது. எந்த நாள் (இன்று முதல் 3 நாட்களுக்குள், ஞாயிறு தவிர) மற்றும் நேரம் (காலை/மதியம்/மாலை) வசதி என்பதைத் தெரிவிக்கவும். (நிறுத்த STOP என அனுப்பவும்)`;
            default:
                return `${hi} ${name}! உங்கள் ${brand} ஆர்டர் (${awb}) டெலிவரிக்கு தொடர்பு கொள்ள முடியவில்லை. இந்த ஆர்டர் இன்னும் வேண்டுமா? விருப்பமான நாள் (இன்று முதல் 3 நாட்களுக்குள்) மற்றும் நேரம் (காலை/மதியம்/மாலை) தெரிவிக்கவும். (நிறுத்த STOP என அனுப்பவும்)`;
        }
    }
    if (lang === 'hinglish') {
        switch (reasonCode) {
            case 'ADDRESS_ISSUE':
                return `${hi} ${name}! Aapka ${brand} order (${awb}) address issue ki wajah se deliver nahi ho paya. Please sahi full address (house/flat no), landmark aur 6-digit pincode share karein taaki hum re-deliver kar sakein. (Band karne ke liye STOP likhein)`;
            case 'COD_NOT_READY':
                return `${hi} ${name}! Aapka ${brand} order (${awb}, ₹${codAmount} COD) deliver nahi ho paya kyunki cash ready nahi tha. Kya main UPI/online prepaid payment link bhej doon, ya delivery reschedule kar doon? (Band karne ke liye STOP likhein)`;
            case 'CUSTOMER_REFUSED':
                return `${hi} ${name}! Hamari team ne note kiya ki aapne ${brand} order (${awb}) lene se mana kiya. Kya aap isko kisi aur din deliver karwana chahte hain ya cancel/return (RTO) mark kar dein? (Band karne ke liye STOP likhein)`;
            case 'FUTURE_DELIVERY_REQUESTED':
                return `${hi} ${name}! Aapka ${brand} order (${awb}) aapke request par hold par hai. Please batayein kis din (aaj se 3 din ke andar, Sunday chhodkar) aur kis slot (subah/dopahar/shaam) mein deliver karein? (Band karne ke liye STOP likhein)`;
            default:
                return `${hi} ${name}! Hum aapke ${brand} order (${awb}) ki delivery try kar rahe the par aapse contact nahi ho paya. Kya aapko yeh order chahiye? Please pasandida din (aaj se 3 din ke andar) aur slot (subah/dopahar/shaam) batayein. (Band karne ke liye STOP likhein)`;
        }
    }
    switch (reasonCode) {
        case 'ADDRESS_ISSUE':
            return `${hi} ${name}! We couldn't deliver your ${brand} order (${awb}) due to an address issue. Please share your complete address (house/flat no), a landmark, and the 6-digit pincode so we can deliver it. (Reply STOP to opt out)`;
        case 'COD_NOT_READY':
            return `${hi} ${name}! We couldn't deliver your ${brand} order (${awb}, ₹${codAmount} COD) as cash wasn't ready. Would you like an online prepaid payment link (UPI/card), or would you prefer to reschedule delivery? (Reply STOP to opt out)`;
        case 'CUSTOMER_REFUSED':
            return `${hi} ${name}! Our courier noted that your ${brand} order (${awb}) was not accepted. Would you like us to re-attempt delivery or mark it for return (RTO)? (Reply STOP to opt out)`;
        case 'FUTURE_DELIVERY_REQUESTED':
            return `${hi} ${name}! Your ${brand} order (${awb}) is on hold as requested. Please tell us your preferred day (today to 3 days ahead, excluding Sunday) and slot (morning/afternoon/evening). (Reply STOP to opt out)`;
        default:
            return `${hi} ${name}! We tried delivering your ${brand} order (${awb}) but couldn't reach you. Do you still want this order? Please reply with your preferred day (today to 3 days ahead) and slot (morning/afternoon/evening). (Reply STOP to opt out)`;
    }
}
export function buildReminder(brand, awb, lang) {
    if (lang === 'hi') {
        return `रिमाइंडर: आपका ${brand} ऑर्डर (${awb}) हमारी डिलीवरी टीम के पास है। कृपया अपना पसंदीदा समय या पता बताएँ, अन्यथा हमारी सपोर्ट टीम आपसे संपर्क करेगी। (रोकने के लिए STOP लिखें)`;
    }
    if (lang === 'ta') {
        return `நினைவூட்டல்: உங்கள் ${brand} ஆர்டர் (${awb}) டெலிவரிக்கு காத்திருக்கிறது. விருப்பமான நேரம் அல்லது முகவரியைப் பகிரவும்; இல்லையெனில் எங்கள் ஆதரவு குழு உங்களைத் தொடர்பு கொள்ளும். (நிறுத்த STOP)`;
    }
    if (lang === 'hinglish') {
        return `Gentle reminder: Aapka ${brand} order (${awb}) abhi pending hai. Please apna preferred slot ya updated address share karein, warna hamari ops team aapko assist karegi. (STOP to opt out)`;
    }
    return `Gentle reminder: Your ${brand} order (${awb}) is awaiting your confirmation. Please share your preferred delivery slot or updated address, otherwise our operations team will follow up with you. (Reply STOP to opt out)`;
}
export function buildOptOutReply(lang) {
    if (lang === 'hi') {
        return 'आपकी सहमति से हमने आपको ऑप्ट-आउट कर दिया है। अब हम आपको इस नंबर पर कोई संदेश नहीं भेजेंगे।';
    }
    if (lang === 'ta') {
        return 'உங்கள் வேண்டுகோளின்படி செய்திகள் நிறுத்தப்பட்டுள்ளன. இனி இந்த எண்ணுக்கு எந்த செய்தியும் அனுப்பப்படாது.';
    }
    if (lang === 'hinglish') {
        return 'Aapko opt-out kar diya gaya hai. Ab aapko is number par koi aur message nahi bheja jayega. Thank you.';
    }
    return 'You have been opted out. We will not send any further messages to you regarding this delivery.';
}
export function buildPoliteCloseReply(lang) {
    if (lang === 'hi') {
        return 'हुई असुविधा के लिए खेद है। हम इस बातचीत को यहीं समाप्त कर रहे हैं। यदि आपको आगे सहायता चाहिए तो कृपया हमारी सहायता टीम से संपर्क करें।';
    }
    if (lang === 'ta') {
        return 'ஏற்பட்ட சிரமத்திற்கு வருந்துகிறோம். இந்த உரையாடலை இங்கே முடிக்கிறோம். தேவைப்பட்டால் எங்கள் ஆதரவு குழுவைத் தொடர்பு கொள்ளவும்.';
    }
    if (lang === 'hinglish') {
        return 'Aapko hui pareshani ke liye maafi chahte hain. Main yeh chat yahin band kar raha hoon. Agar aapko madad chahiye toh aap hamari ops support team se sampark kar sakte hain.';
    }
    return 'We sincerely apologize for the inconvenience. We will close this chat now — please feel free to reach out to our operations support team anytime you need help.';
}
export function buildNoPromiseReply(lang) {
    if (lang === 'hi') {
        return 'माफ़ कीजिए, मैं कोई छूट, रिफंड या मुफ्त डिलीवरी का वादा नहीं कर सकता। क्या आप इस ऑर्डर को किसी और समय रीशेड्यूल करना चाहेंगे, या फिर इसे वापस (RTO) कर दें?';
    }
    if (lang === 'ta') {
        return 'மன்னிக்கவும், என்னால் எந்த தள்ளுபடி, பணம் திரும்பப் பெறுதல் அல்லது இலவச டெலிவரி வழங்க இயலாது. உங்கள் ஆர்டரை வேறு நேரத்தில் மீண்டும் டெலிவரி செய்யவா அல்லது திருப்பி அனுப்ப (RTO) வேண்டுமா?';
    }
    if (lang === 'hinglish') {
        return 'Sorry, main koi discount, refund ya free delivery offer nahi kar sakta. Kya aap delivery reschedule karna chahenge, ya order return (RTO) mark kar dein?';
    }
    return "I'm sorry, I cannot offer any discount, refund, or free delivery. Would you like to reschedule the delivery as-is, or should I mark it for return (RTO)?";
}
export function buildRedirectReply(brand, awb, lang) {
    if (lang === 'hi') {
        return `मैं केवल आपके ${brand} ऑर्डर (${awb}) की डिलीवरी में सहायता कर सकता हूँ। कृपया बताएँ क्या आप नया समय चुनना चाहते हैं, पता बदलना चाहते हैं, या ऑनलाइन भुगतान करना चाहते हैं?`;
    }
    if (lang === 'ta') {
        return `உங்கள் ${brand} ஆர்டர் (${awb}) டெலிவரி தொடர்பாக மட்டுமே என்னால் உதவ முடியும். புதிய நேரம், முகவரி மாற்றம் அல்லது ஆன்லைன் பேமெண்ட் குறித்து தெரிவிக்கவும்.`;
    }
    if (lang === 'hinglish') {
        return `Main sirf aapke ${brand} order (${awb}) ki delivery mein help kar sakta hoon. Please batayein — kya aap delivery reschedule karna chahte hain, address update karein, ya prepaid link bhej doon?`;
    }
    return `I can only assist with your ${brand} delivery (${awb}). Would you like to pick a new delivery slot, update the address, or switch to prepaid?`;
}
export function buildConfirmReattempt(offset, dateStr, slot, wasSundayShifted, lang) {
    const dayLabel = formatDayOffsetLabel(offset, dateStr, lang);
    const slotLabel = formatSlotLabel(slot, lang);
    if (lang === 'hi') {
        const sun = wasSundayShifted ? ' (रविवार को डिलीवरी बंद होती है, इसलिए अगले उपलब्ध दिन का चयन किया गया है)' : '';
        return `कृपया पुष्टि करें: क्या मैं आपकी डिलीवरी ${dayLabel}, ${slotLabel} के लिए रीशेड्यूल कर दूँ?${sun} (हाँ/नहीं)`;
    }
    if (lang === 'ta') {
        const sun = wasSundayShifted ? ' (ஞாயிறு டெலிவரி இல்லை என்பதால் அடுத்த நாள் தேர்வு செய்யப்பட்டுள்ளது)' : '';
        return `உறுதிப்படுத்தவும்: உங்கள் டெலிவரியை ${dayLabel}, ${slotLabel} நேரத்திற்கு மாற்றவா?${sun} (ஆம்/இல்லை)`;
    }
    if (lang === 'hinglish') {
        const sun = wasSundayShifted ? ' (Sunday ko delivery nahi hoti, isliye next available day select kiya hai)' : '';
        return `Please confirm karein: Kya main aapki delivery ${dayLabel}, ${slotLabel} ke liye schedule kar doon?${sun} (Haan/Nahi)`;
    }
    const sun = wasSundayShifted ? ' (Note: we do not deliver on Sundays, so I picked the next available day.)' : '';
    return `Please confirm: Should I reschedule your delivery for ${dayLabel}, ${slotLabel}?${sun} (Yes/No)`;
}
export function buildConfirmAddress(line1, landmark, pincode, lang) {
    if (lang === 'hi') {
        return `कृपया इस अपडेटेड पते की पुष्टि करें:\n• पता: ${line1}\n• लैंडमार्क: ${landmark}\n• पिनकोड: ${pincode}\nक्या यह सही है? (हाँ/नहीं)`;
    }
    if (lang === 'ta') {
        return `இந்தப் புதிய முகவரியை உறுதிப்படுத்தவும்:\n• முகவரி: ${line1}\n• அடையாளம்: ${landmark}\n• பின்கோடு: ${pincode}\nஇது சரியா? (ஆம்/இல்லை)`;
    }
    if (lang === 'hinglish') {
        return `Please yeh updated address confirm karein:\n• Address: ${line1}\n• Landmark: ${landmark}\n• Pincode: ${pincode}\nKya yeh sahi hai? (Haan/Nahi)`;
    }
    return `Please confirm your updated address:\n• Address: ${line1}\n• Landmark: ${landmark}\n• Pincode: ${pincode}\nIs this correct? (Yes/No)`;
}
export function buildInvalidPincodeReply(pincode, valid, lang) {
    if (lang === 'hi') {
        const reason = !valid ? '6-अंकों का मान्य पिनकोड नहीं है' : 'अभी हमारे डिलीवरी क्षेत्र (serviceable) में नहीं है';
        return `माफ़ कीजिए, पिनकोड ${pincode} ${reason}। कृपया सही 6-अंकों का पिनकोड भेजें।`;
    }
    if (lang === 'ta') {
        const reason = !valid ? 'சரியான 6 இலக்க பின்கோடு அல்ல' : 'தற்போது எங்கள் சேவை பகுதியில் இல்லை';
        return `மன்னிக்கவும், பின்கோடு ${pincode} ${reason}. சரியான 6 இலக்க பின்கோடை அனுப்பவும்.`;
    }
    if (lang === 'hinglish') {
        const reason = !valid ? 'ek valid 6-digit pincode nahi hai' : 'abhi hamare serviceable area mein nahi hai';
        return `Sorry, pincode ${pincode} ${reason}. Please sahi 6-digit pincode share karein.`;
    }
    const reason = !valid ? 'is not a valid 6-digit pincode' : 'is currently not serviceable by us';
    return `Sorry, pincode ${pincode} ${reason}. Please share a valid 6-digit serviceable pincode.`;
}
export function buildConfirmPrepaid(codAmount, lang) {
    if (lang === 'hi') {
        return `कृपया पुष्टि करें: क्या मैं ₹${codAmount} के आपके COD ऑर्डर को ऑनलाइन प्रीपेड भुगतान में बदलकर लिंक भेज दूँ? (हाँ/नहीं)`;
    }
    if (lang === 'ta') {
        return `உறுதிப்படுத்தவும்: உங்கள் ₹${codAmount} COD ஆர்டரை ஆன்லைன் ப்ரீபெய்ட் பேமெண்டாக மாற்றி இணைப்பை அனுப்பவா? (ஆம்/இல்லை)`;
    }
    if (lang === 'hinglish') {
        return `Please confirm karein: Kya main aapke ₹${codAmount} COD order ko prepaid mein switch karke online payment link bhej doon? (Haan/Nahi)`;
    }
    return `Please confirm: Should I switch your ₹${codAmount} COD order to prepaid and send you the online payment link? (Yes/No)`;
}
export function buildConfirmRto(lang) {
    if (lang === 'hi') {
        return 'समझ गया। कृपया पुष्टि करें: क्या मैं आपका ऑर्डर रद्द करके वापस (RTO) मार्क कर दूँ? (हाँ/नहीं)';
    }
    if (lang === 'ta') {
        return 'புரிந்தது. உறுதிப்படுத்தவும்: உங்கள் ஆர்டரை ரத்து செய்து திருப்பி அனுப்ப (RTO) குறிக்கவா? (ஆம்/இல்லை)';
    }
    if (lang === 'hinglish') {
        return 'Samajh gaya. Please confirm karein: Kya main is order ko cancel karke return (RTO) mark kar doon? (Haan/Nahi)';
    }
    return 'Understood. Please confirm: Should I cancel this order and mark it for return (RTO)? (Yes/No)';
}
export function buildDoneReattempt(awb, dateStr, slot, lang) {
    const slotLabel = formatSlotLabel(slot, lang);
    if (lang === 'hi')
        return `धन्यवाद! आपका ऑर्डर ${awb} अब ${dateStr}, ${slotLabel} के लिए रीशेड्यूल हो गया है।`;
    if (lang === 'ta')
        return `நன்றி! உங்கள் ஆர்டர் ${awb} இப்போது ${dateStr}, ${slotLabel} நேரத்திற்கு மாற்றப்பட்டுள்ளது.`;
    if (lang === 'hinglish')
        return `Done! Aapka order ${awb} ab ${dateStr}, ${slotLabel} ke liye reschedule ho gaya hai. Thank you!`;
    return `All set! Your order ${awb} has been rescheduled for ${dateStr}, ${slotLabel}. Thank you!`;
}
export function buildDoneAddress(awb, pincode, lang) {
    if (lang === 'hi')
        return `धन्यवाद! ऑर्डर ${awb} का नया पता (पिनकोड ${pincode}) सिस्टम में अपडेट कर दिया गया है। हमारी टीम इसे जल्द डिलीवर करेगी।`;
    if (lang === 'ta')
        return `நன்றி! ஆர்டர் ${awb}க்கான புதிய முகவரி (பின்கோடு ${pincode}) புதுப்பிக்கப்பட்டது. விரைவில் டெலிவரி செய்யப்படும்.`;
    if (lang === 'hinglish')
        return `Done! Order ${awb} ka updated address (pincode ${pincode}) save ho gaya hai. Courier next run par wahan deliver karega.`;
    return `Done! Your updated address (pincode ${pincode}) for order ${awb} has been saved in our system for the next delivery run.`;
}
export function buildDonePrepaid(awb, paymentLink, lang) {
    const link = paymentLink || `https://pay.dellivery.example/${awb}`;
    if (lang === 'hi')
        return `धन्यवाद! आपका ऑर्डर ${awb} प्रीपेड में बदल दिया गया है। कृपया इस लिंक से भुगतान पूरा करें: ${link}`;
    if (lang === 'ta')
        return `நன்றி! உங்கள் ஆர்டர் ${awb} ஆன்லைன் பேமெண்டாக மாற்றப்பட்டுள்ளது. இந்த இணைப்பில் பணம் செலுத்தவும்: ${link}`;
    if (lang === 'hinglish')
        return `Done! Aapka order ${awb} prepaid mein switch ho gaya hai. Is link se payment complete karein: ${link}`;
    return `Done! Your order ${awb} has been switched to prepaid. Please complete payment here: ${link}`;
}
export function buildDoneRto(awb, lang) {
    if (lang === 'hi')
        return `ठीक है, ऑर्डर ${awb} को वापसी (RTO) के लिए मार्क कर दिया गया है। कोई परेशानी हुई हो तो खेद है।`;
    if (lang === 'ta')
        return `சரி, ஆர்டர் ${awb} திருப்பி அனுப்புவதற்காக (RTO) குறிக்கப்பட்டுள்ளது. ஏற்பட்ட சிரமத்திற்கு வருந்துகிறோம்.`;
    if (lang === 'hinglish')
        return `Theek hai, order ${awb} ko return (RTO) ke liye mark kar diya gaya hai. Agar kuch aur madad chahiye ho toh batayein.`;
    return `Your order ${awb} has been marked for return (RTO). We're sorry for any inconvenience.`;
}
