package org.thirlmere.khstudio.remote;

import org.json.JSONArray;
import org.json.JSONObject;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/** LAN-only, credential-free discovery. The selected PC is contacted over TLS. */
final class LanDiscovery {
    private static final int PORT=19104;
    static boolean local(InetAddress address) {
        return address instanceof Inet4Address && !address.isLoopbackAddress() &&
            (address.isSiteLocalAddress() || address.isLinkLocalAddress());
    }
    static JSONArray scan(String previous) throws Exception {
        Set<InetAddress> targets=new LinkedHashSet<>();targets.add(InetAddress.getByName("255.255.255.255"));
        for(NetworkInterface adapter:Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if(!adapter.isUp()||adapter.isLoopback())continue;
            for(InterfaceAddress binding:adapter.getInterfaceAddresses())
                if(local(binding.getAddress())&&binding.getBroadcast()!=null)targets.add(binding.getBroadcast());
        }
        // A known PC may still be reachable when the router filters broadcast.
        try{InetAddress remembered=InetAddress.getByName(new URL(previous).getHost());if(local(remembered))targets.add(remembered);}catch(Exception ignored){}
        String nonce=UUID.randomUUID().toString();
        byte[] query=new JSONObject().put("service","kh-studio").put("version",1).put("nonce",nonce).toString().getBytes(StandardCharsets.UTF_8);
        LinkedHashMap<String,JSONObject> instances=new LinkedHashMap<>();
        try(DatagramSocket socket=new DatagramSocket()) {
            socket.setBroadcast(true);socket.setSoTimeout(300);
            long until=android.os.SystemClock.elapsedRealtime()+5000,nextSend=0;
            while(android.os.SystemClock.elapsedRealtime()<until&&!Thread.currentThread().isInterrupted()) {
                long now=android.os.SystemClock.elapsedRealtime();
                if(now>=nextSend){for(InetAddress target:targets)try{socket.send(new DatagramPacket(query,query.length,target,PORT));}catch(java.io.IOException ignored){}nextSend=now+1400;}
                byte[] bytes=new byte[2048];DatagramPacket packet=new DatagramPacket(bytes,bytes.length);
                try{socket.receive(packet);}catch(SocketTimeoutException timeout){continue;}
                if(!local(packet.getAddress())||packet.getPort()!=PORT||packet.getLength()==bytes.length)continue;
                try{
                    JSONObject info=new JSONObject(new String(packet.getData(),0,packet.getLength(),StandardCharsets.UTF_8));
                    int port=info.getInt("port");String fingerprint=info.getString("fingerprint");
                    if(!"kh-studio".equals(info.optString("service"))||info.optInt("version")!=1||!nonce.equals(info.optString("nonce"))||port<1024||port>65534||!fingerprint.matches("[a-fA-F0-9]{64}"))continue;
                    String host=packet.getAddress().getHostAddress();
                    JSONObject instance=new JSONObject().put("name",info.optString("name","KH Studio").substring(0,Math.min(100,info.optString("name","KH Studio").length())))
                        .put("address","https://"+host+":"+port).put("host",host).put("fingerprint",fingerprint).put("pinConfigured",info.optBoolean("pinConfigured"));
                    instances.put(fingerprint.toLowerCase(),instance);
                }catch(org.json.JSONException ignored){}
            }
        }
        return new JSONArray(instances.values());
    }
}
