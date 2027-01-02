// 慢慢买每日自动签到 (Loon)
// 抓取: 打开慢慢买签到页时, 自动保存登录 Body 与 Cookie 到本地持久存储
// 签到: cron 定时用保存的登录态请求签到接口, 结果弹通知
// 数据只存在手机本地, 只请求 apph5.manmanbuy.com

const LOGIN_URL = 'https://apph5.manmanbuy.com/taolijin/login.aspx';
const CHECKIN_URL = 'https://apph5.manmanbuy.com/renwu/index.aspx';
const KEY_COOKIE = 'mmb_checkin_cookie';
const KEY_BODY = 'mmb_login_body';
const KEY_USERNAME = 'mmb_username';
const KEY_DEVICEID = 'mmb_deviceid';
const KEY_LOTTERY_URL = 'mmb_lottery_url';
const KEY_LOTTERY_BODY = 'mmb_lottery_body';
const KEY_NOTIFIED = 'mmb_ck_notified';
const KEY_SIGN_URL = 'mmb_sign_url';
const KEY_SIGN_BODY = 'mmb_sign_body';

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 - mmbWebBrowse - ios';

function notify(subtitle, body) {
  $notification.post('慢慢买签到', subtitle, body || '');
}

function baseHeaders(cookie) {
  return {
    'Accept': 'application/json, text/javascript, */*; q=0.01',
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'Cookie': cookie || '',
    'Origin': 'https://apph5.manmanbuy.com',
    'Referer': CHECKIN_URL,
    'User-Agent': UA,
    'X-Requested-With': 'XMLHttpRequest'
  };
}

// ---- 抓取模式: MITM 命中登录/日志请求时保存登录态 ----
if (typeof $request !== 'undefined' && $request && $request.url) {
  const url = $request.url;
  const headers = $request.headers || {};
  const body = $request.body || '';
  try {
    if (/\/taolijin\/login\.aspx/.test(url) && !('savedata' in headers) && body) {
      if ($persistentStore.read(KEY_BODY) !== body) {
        const first = !$persistentStore.read(KEY_BODY);
        $persistentStore.write(body, KEY_BODY);
        if (first && !$persistentStore.read(KEY_NOTIFIED)) { $persistentStore.write('1', KEY_NOTIFIED); notify('登录信息已保存', '自动签到已就绪'); }
      }
    } else if (/\/taolijin\/logserver\.aspx/.test(url)) {
      const cookie = headers['Cookie'] || headers['cookie'] || '';
      const deviceid = (body.match(/deviceid=([^&]*)/) || [])[1] || '';
      const username = (body.match(/username=([^&]*)/) || [])[1] || '';
      if (cookie && ($persistentStore.read(KEY_COOKIE) !== cookie ||
          $persistentStore.read(KEY_USERNAME) !== username)) {
        const first = !$persistentStore.read(KEY_COOKIE);
        $persistentStore.write(cookie, KEY_COOKIE);
        if (username) $persistentStore.write(username, KEY_USERNAME);
        if (deviceid) $persistentStore.write(deviceid, KEY_DEVICEID);
        if (first && !$persistentStore.read(KEY_NOTIFIED)) { $persistentStore.write('1', KEY_NOTIFIED); notify('Cookie 已保存', '自动签到已就绪'); }
      }
    }
    if (/sign|qiandao|renwu|checkin|buqian/i.test(url) && body) {
      if ($persistentStore.read(KEY_SIGN_URL) !== url || $persistentStore.read(KEY_SIGN_BODY) !== body) {
        $persistentStore.write(url, KEY_SIGN_URL);
        $persistentStore.write(body, KEY_SIGN_BODY);
        notify('签到接口已保存', '以后每天自动签到');
      }
    }
    if (/lottery|draw|choujiang|turntable|dazhuanpan|prize|wheel|zhuanpan/i.test(url) && body !== undefined) {
      if ($persistentStore.read(KEY_LOTTERY_URL) !== url || $persistentStore.read(KEY_LOTTERY_BODY) !== body) {
        $persistentStore.write(url, KEY_LOTTERY_URL);
        $persistentStore.write(body || '', KEY_LOTTERY_BODY);
        notify('抽奖接口已保存', '以后每天自动抽奖');
      }
    }
  } catch (e) {
    console.log('慢慢买抓取异常: ' + e);
  }
  $done({});
} else {
  // ---- 签到模式: cron 触发 ----
  const cookie = $persistentStore.read(KEY_COOKIE);
  const loginBody = $persistentStore.read(KEY_BODY);
  if (!cookie || !loginBody) {
    notify('还没抓到登录信息', '打开慢慢买签到页一次即可自动保存');
    $done();
  } else {
    const loginOpts = {
      url: LOGIN_URL,
      headers: Object.assign(baseHeaders(cookie), { 'savedata': 'false' }),
      body: loginBody
    };
    $httpClient.post(loginOpts, function (err, resp, data) {
      if (err) {
        notify('签到失败', '登录请求出错: ' + err);
        $done();
        return;
      }
      const signUrl = $persistentStore.read(KEY_SIGN_URL);
      const checkinOpts = {
        url: signUrl || CHECKIN_URL,
        headers: baseHeaders(cookie),
        body: signUrl ? ($persistentStore.read(KEY_SIGN_BODY) || '') : ''
      };
      $httpClient.post(checkinOpts, function (err2, resp2, data2) {
        if (err2) {
          notify('签到失败', '签到请求出错: ' + err2);
          $done();
          return;
        }
        const text = String(data2 || '');
        console.log('慢慢买签到响应: ' + text.slice(0, 500));
        if (/已签到|签到成功|success|\"code\"\\s*:\\s*0/.test(text)) {
          notify('签到完成', text.slice(0, 120));
        } else if (/登录|login|未登录/.test(text)) {
          notify('登录态可能过期', '打开慢慢买签到页刷新一次登录信息');
        } else {
          notify('签到请求已发送', text.slice(0, 120) || ('HTTP ' + (resp2 && resp2.status)));
        }
        const lotUrl = $persistentStore.read(KEY_LOTTERY_URL);
        if (lotUrl) {
          $httpClient.post({ url: lotUrl, headers: baseHeaders(cookie), body: $persistentStore.read(KEY_LOTTERY_BODY) || '' }, function (err3, resp3, data3) {
            if (err3) notify('抽奖失败', String(err3));
            else notify('抽奖完成', String(data3 || '').slice(0, 120));
            $done();
          });
        } else {
          $done();
        }
      });
    });
  }
}
