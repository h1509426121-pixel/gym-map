package io.github.h1509426121pixel.easypro;

import android.os.Bundle;
import android.graphics.Color;
import android.net.Uri;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.content.Context;
import android.webkit.WebView;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebResourceError;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import org.apache.cordova.CordovaActivity;
import org.apache.cordova.engine.SystemWebView;
import org.apache.cordova.engine.SystemWebViewClient;
import org.apache.cordova.engine.SystemWebViewEngine;
import java.io.IOException;
import java.util.Collections;
import java.util.concurrent.atomic.AtomicBoolean;

/** The built-in shell is served only on the existing trusted HTTPS origin.
 * No bridge, TLS bypass, external URL interception or API caching is added. */
public class MainActivity extends CordovaActivity {
    private static final String HOST="h1509426121-pixel.github.io";
    private static final String ROOT="https://"+HOST+"/gym-map/";
    private final AtomicBoolean firstNavigation=new AtomicBoolean(true);
    private final AtomicBoolean fallbackUsed=new AtomicBoolean(false);
    private SystemWebView view;
    private boolean firstInstall;

    private static boolean isShell(Uri u) {
        return u!=null && "https".equals(u.getScheme()) && HOST.equals(u.getHost()) &&
            (u.getPort()==-1 || u.getPort()==443) &&
            ("/gym-map/".equals(u.getPath()) || "/gym-map/index.html".equals(u.getPath()));
    }
    private boolean hasNetwork() {
        try {
            ConnectivityManager cm=(ConnectivityManager)getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkCapabilities caps=cm.getNetworkCapabilities(cm.getActiveNetwork());
            return caps!=null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        } catch(Exception e){return true;}
    }
    private WebResourceResponse bundled() {
        try {
            return new WebResourceResponse("text/html","UTF-8",200,"OK",
                Collections.singletonMap("Cache-Control","no-store"),
                getAssets().open("www/bootstrap/index.html"));
        }catch(IOException e){return null;}
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        firstInstall=!getPreferences(MODE_PRIVATE).getBoolean("ep_booted",false);
        init();
        view=(SystemWebView)appView.getView();
        view.setBackgroundColor(Color.rgb(245,247,250));
        getWindow().setStatusBarColor(Color.rgb(245,247,250));
        getWindow().setNavigationBarColor(Color.rgb(245,247,250));
        WindowCompat.getInsetsController(getWindow(),view).setAppearanceLightStatusBars(true);
        WindowCompat.getInsetsController(getWindow(),view).setAppearanceLightNavigationBars(true);
        view.setWebViewClient(new SystemWebViewClient((SystemWebViewEngine)appView.getEngine()){
            @Override public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest req) {
                Uri u=req.getUrl();
                if(req.isForMainFrame() && "GET".equals(req.getMethod()) && isShell(u)) {
                    // Let a previously installed WebView serve its latest service-worker cache even when offline.
                    // Bundled HTML is last resort after transport failure, not the normal offline path.
                    boolean initial=firstNavigation.getAndSet(false);
                    boolean forceFallback="1".equals(u.getQueryParameter("epfallback"));
                    if(u.getQueryParameter("epv")==null && (forceFallback || (initial && firstInstall))){
                        WebResourceResponse local=bundled();
                        if(local!=null)return local;
                    }
                }
                return super.shouldInterceptRequest(web,req);
            }
            @Override public void onPageFinished(WebView web,String url){
                super.onPageFinished(web,url);
                if(isShell(Uri.parse(url)))getPreferences(MODE_PRIVATE).edit().putBoolean("ep_booted",true).apply();
            }
            @Override public void onReceivedError(WebView web,WebResourceRequest req,WebResourceError error){
                int code=error.getErrorCode();
                // Only transient transport failures, never TLS or authentication failures.
                if(req.isForMainFrame() && isShell(req.getUrl()) &&
                   req.getUrl().getQueryParameter("epv")==null &&
                   (code==ERROR_HOST_LOOKUP||code==ERROR_CONNECT||code==ERROR_TIMEOUT||code==ERROR_IO) &&
                   fallbackUsed.compareAndSet(false,true)){
                    web.post(()->web.loadUrl(ROOT+"?epfallback=1"));return;
                }
                super.onReceivedError(web,req,error);
            }
        });
        getOnBackPressedDispatcher().addCallback(this,new OnBackPressedCallback(true){
            @Override public void handleOnBackPressed(){
                if(view==null || view.getUrl()==null || !isShell(Uri.parse(view.getUrl()))){moveTaskToBack(true);return;}
                view.evaluateJavascript("(function(){const d=Array.from(document.querySelectorAll('dialog[open]')).pop();if(d){d.close();return true;}if(document.querySelector('#view-journal')?.getAttribute('aria-pressed')!=='true'){document.querySelector('#view-journal')?.click();return true;}return false;})()",value->{if(!"true".equals(value))moveTaskToBack(true);});
            }
        });
        loadUrl(launchUrl);
    }
}
