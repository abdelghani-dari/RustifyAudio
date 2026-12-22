# Keep ZXing QR decoder internals intact when R8 minification is enabled
-keep class com.google.zxing.** { *; }
-dontwarn com.google.zxing.**
