package com.boikhata.ledger;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BoiKhataNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
