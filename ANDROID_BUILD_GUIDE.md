# বইখাতা — অফলাইন Android APK বিল্ড ও ফ্রি আপডেট গাইড

এই প্রজেক্টটি **Capacitor** এবং **GitHub Actions** ব্যবহার করে সম্পূর্ণ বিনামূল্যে অফলাইন Android APK তৈরি ও আপডেট করার জন্য প্রস্তুত।

## গুরুত্বপূর্ণ স্থায়ী তথ্য (কখনো পরিবর্তন করবেন না)
- **Application ID:** `com.boikhata.ledger`
- একই **Signing Key (`.jks`)** প্রতিটি ভার্সনে ব্যবহার করতে হবে—তাহলেই পুরোনো অ্যাপের উপর নতুন APK আপডেট হবে এবং আগের সব বিক্রয় ও মূল্যের তথ্য (IndexedDB) অক্ষত থাকবে।

## ১. একবারের জন্য Signing Key তৈরি ও GitHub Secrets সেট করা

আপনার কম্পিউটারে একটি নতুন Keystore তৈরি করুন (পাসওয়ার্ড নিরাপদ স্থানে লিখে রাখুন):

```bash
keytool -genkey -v -keystore boikhata-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias boikhata
base64 -w 0 boikhata-release.jks > keystore.b64
```

এরপর GitHub রিপোজিটরির **Settings → Secrets and variables → Actions → New repository secret** এ নিচের ৪টি Secret যোগ করুন:

1. `KEYSTORE_BASE64` — `keystore.b64` ফাইলের পুরো টেক্সট
2. `KEYSTORE_PASSWORD` — Keystore পাসওয়ার্ড
3. `KEY_ALIAS` — `boikhata`
4. `KEY_PASSWORD` — Key পাসওয়ার্ড

> ⚠️ কখনো `.jks` ফাইল বা পাসওয়ার্ড GitHub রিপোজিটরিতে আপলোড করবেন না।

## ২. নতুন Android APK তৈরি ও প্রকাশ করা

নতুন APK স্বয়ংক্রিয়ভাবে তৈরি হবে:
- `main` বা `master` ব্রাঞ্চে কোড পুশ করলে (Artifact হিসেবে আপলোড হবে), অথবা
- Git Tag পুশ করলে (GitHub Release-এও যুক্ত হবে):

```bash
git tag v2.0.1
git push origin v2.0.1
```

অথবা GitHub-এর **Actions → Build Android APK → Run workflow** থেকে ম্যানুয়ালি বিল্ড করুন (ইচ্ছে হলে `create_release` চালু করে সরাসরি Release প্রকাশ করতে পারবেন)।

বিল্ড ফাইল ডাউনলোড করবেন কোথায়:
- প্রতিটি সফল বিল্ডে: **Actions → Build Android APK → সাম্প্রতিক Run → Artifacts** (`boikhata-android-apk-v...`)
- ট্যাগ বা Release বিল্ডে: **Releases** পেজ থেকে:
  - `boikhata-v<version>.apk`
  - `version-manifest.json`

## ৩. অ্যাপের ভেতরে আপডেট সিস্টেম চালু করা

বইখাতা অ্যাপের **ব্যাকআপ ও সেটিংস → Android অ্যাপ আপডেট** ঘরে নিচের URL বসান এবং সেটিংস সংরক্ষণ করুন:

```
https://github.com/<USERNAME>/<REPO>/releases/latest/download/version-manifest.json
```

- ইন্টারনেট থাকলেই **আপডেট চেক করুন** বাটনে নতুন ভার্সন ও বিবরণ দেখাবে।
- আপডেটের আগে অ্যাপ থেকে **ব্যাকআপ ডাউনলোড (JSON)** করে নিন।
- ডাউনলোড হওয়া `.apk` ফাইলটি **Android Package Installer**-এর মাধ্যমে আপনার অনুমতি নিয়ে ইনস্টল হবে—কখনো নীরবে ইনস্টল হবে না।
- ইন্টারনেট ছাড়া আপডেট করতে হলে ফোনে থাকা `.apk` ফাইলটি সরাসরি File Manager থেকে খুলে ইনস্টল করুন।
