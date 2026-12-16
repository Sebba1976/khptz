package org.thirlmere.khstudio.remote;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.WindowManager;
import androidx.appcompat.app.AppCompatActivity;
import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;
import org.json.JSONObject;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

public class MainActivity extends AppCompatActivity {
    private WebView web;
    private SharedPreferences preferences;
    private final ExecutorService network=Executors.newFixedThreadPool(6);
    private volatile String address="", fingerprint="", launch="";
    @SuppressLint({"SetJavaScriptEnabled","AddJavascriptInterface"})
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        preferences=getSharedPreferences("kh-remote",MODE_PRIVATE);
        address=preferences.getString("address","");fingerprint=preferences.getString("fingerprint","");
        if(getIntent().getData()!=null)launch=getIntent().getData().toString();
        web=new WebView(this);web.setBackgroundColor(0xff101820);
        web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccessFromFileURLs(false);web.getSettings().setAllowUniversalAccessFromFileURLs(false);
        web.addJavascriptInterface(new Bridge(),"KHNative");
        web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return !request.getUrl().toString().startsWith("file:///android_asset/remote/");}});
        setContentView(web);web.loadUrl("file:///android_asset/remote/index.html");
    }
    private void result(String id,boolean ok,String value){runOnUiThread(()->{if(!isFinishing()&&!isDestroyed()&&web!=null)web.evaluateJavascript("window.khNativeResult("+JSONObject.quote(id)+","+ok+","+JSONObject.quote(value)+")",null);});}
    private JSONObject request(String path,String method,String body,String token,boolean image) throws Exception {
        if(!path.matches("(?:pair|state|action|page|heartbeat|release|stop|camera|frame(?:\\?source=(?:camera|program))?)")||!(method.equals("GET")||method.equals("POST")))throw new Exception("Invalid remote operation");
        final String base=address,pin=fingerprint;
        if(base.isEmpty()||!pin.matches("[a-fA-F0-9]{64}"))throw new Exception("Find and select your KH Studio PC first");
        URL url=new URL(base+"/remote/api/"+path);
        SSLContext context=SSLContext.getInstance("TLS");
        context.init(null,new TrustManager[]{new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String type) throws java.security.cert.CertificateException{throw new java.security.cert.CertificateException("Client certificates not supported");}
            public void checkServerTrusted(X509Certificate[] chain,String type) throws java.security.cert.CertificateException{
                try {chain[0].checkValidity();byte[] hash=MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());StringBuilder actual=new StringBuilder();for(byte b:hash)actual.append(String.format("%02x",b));if(!MessageDigest.isEqual(actual.toString().getBytes(StandardCharsets.US_ASCII),pin.toLowerCase().getBytes(StandardCharsets.US_ASCII)))throw new Exception("PC identity changed. Find and select the PC again.");}
                catch(Exception error){throw new java.security.cert.CertificateException(error);}
            }
        }},null);
        HttpsURLConnection connection=(HttpsURLConnection)url.openConnection();
        connection.setSSLSocketFactory(context.getSocketFactory());
        // Keep the platform hostname verifier: TLS certificates include this PC's LAN IPs.
        connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(5000);connection.setReadTimeout(path.equals("action")?90000:8000);connection.setRequestMethod(method);
        if(token.matches("[A-Za-z0-9_-]{43}"))connection.setRequestProperty("Authorization","Bearer "+token);
        if(method.equals("POST")){connection.setRequestProperty("Content-Type","application/json");connection.setDoOutput(true);try(java.io.OutputStream output=connection.getOutputStream()){output.write(body.getBytes(StandardCharsets.UTF_8));}}
        try {
            int status=connection.getResponseCode();InputStream input=status<400?connection.getInputStream():connection.getErrorStream();
            byte[] bytes;try(InputStream stream=input;java.io.ByteArrayOutputStream output=new java.io.ByteArrayOutputStream()){if(stream!=null){byte[] buffer=new byte[8192];int count;while((count=stream.read(buffer))!=-1){output.write(buffer,0,count);if(output.size()>4000000)throw new Exception("Response too large");}}bytes=output.toByteArray();}
            if(status>=300){String text=new String(bytes,StandardCharsets.UTF_8);throw new Exception(new JSONObject(text).optString("error","PC request failed ("+status+")"));}
            if(image)return new JSONObject().put("image","data:image/jpeg;base64,"+Base64.encodeToString(bytes,Base64.NO_WRAP));
            return new JSONObject(new String(bytes,StandardCharsets.UTF_8));
        } finally {connection.disconnect();}
    }
    public class Bridge {
        @JavascriptInterface public void discover(String id){network.submit(()->{try{result(id,true,new JSONObject().put("instances",LanDiscovery.scan(address)).toString());}catch(Exception error){result(id,false,"Could not search this network. Check Wi-Fi and try again.");}});}
        @JavascriptInterface public void configure(String text){try{JSONObject info=new JSONObject(text);URL url=new URL(info.getString("address"));String pin=info.getString("fingerprint");if(!url.getProtocol().equals("https")||!url.getPath().isEmpty()||url.getUserInfo()!=null||!pin.matches("[a-fA-F0-9]{64}"))return;address=info.getString("address");fingerprint=pin;preferences.edit().putString("address",address).putString("fingerprint",fingerprint).apply();}catch(Exception ignored){}}
        @JavascriptInterface public void rememberToken(String token){if(token.isEmpty()||token.matches("[A-Za-z0-9_-]{43}"))preferences.edit().putString("token",token).apply();}
        @JavascriptInterface public String launchLink(){String value=launch;launch="";return value;}
        @JavascriptInterface public void request(String id,String path,String method,String body,String token,boolean image){network.submit(()->{try{result(id,true,MainActivity.this.request(path,method,body,token,image).toString());}catch(Exception error){result(id,false,error.getMessage()==null?"Unable to connect to PC":error.getMessage());}});}
        @JavascriptInterface public void scan(){runOnUiThread(()->new IntentIntegrator(MainActivity.this).setDesiredBarcodeFormats(IntentIntegrator.QR_CODE).setBeepEnabled(false).setOrientationLocked(false).setPrompt("Scan the pairing QR shown in KH Studio on your PC").initiateScan());}
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){IntentResult value=IntentIntegrator.parseActivityResult(requestCode,resultCode,data);if(value!=null){if(value.getContents()!=null)web.evaluateJavascript("window.dispatchEvent(new CustomEvent('kh-qr',{detail:"+JSONObject.quote(value.getContents())+"}))",null);return;}super.onActivityResult(requestCode,resultCode,data);}
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);if(intent.getData()!=null){String link=intent.getData().toString();web.evaluateJavascript("window.dispatchEvent(new CustomEvent('kh-qr',{detail:"+JSONObject.quote(link)+"}))",null);}}
    @Override protected void onPause(){String token=preferences.getString("token","");if(!token.isEmpty())network.submit(()->{try{request("release","POST","{}",token,false);}catch(Exception ignored){}});if(web!=null)web.evaluateJavascript("window.khReleaseAll && window.khReleaseAll()",null);super.onPause();}
    @Override protected void onDestroy(){network.shutdown();if(web!=null)web.destroy();super.onDestroy();}
}
