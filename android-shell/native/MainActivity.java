package app.teleshelf.android;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins that live in this app, not in an npm package, are registered by hand.
        registerPlugin(MediaBackupPlugin.class);
        super.onCreate(savedInstanceState);

        // Back (button or gesture) goes to the previous page, like a browser. On the first
        // page it sends the app to the background instead of closing it, so an upload or
        // backup in progress isn't cut off.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web != null && web.canGoBack()) {
                    web.goBack();
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }
}
