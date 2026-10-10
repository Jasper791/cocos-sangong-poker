/*
 * 三公算法
 * 规则基准: 《三公游戏规则.md》版本1两广基准
 *   - 牌型: 三公 > 豹子(仅开启强化时) > 正常 (文档 L61-69/L79-84)
 *   - 比对: 点数 → 最大单张(A<2<...<K) → 同点庄家胜 (文档 L74/L75)
 *   - 花色比较/豹子强化为可选配置 (文档 L76/L87)
 */
let gameProto = require('./SGProto');

class GameLogic {
	constructor () {
		this.cards = [];
		/* 规则开关 (默认=文档版本1基准), 由 SGModel 收到 gameRule 时调 setRule 更新 */
		this.baoziOn = false; /* 豹子强化: false=555按点数算  true=豹子大牌(仅次于三公) */
		this.biHuaSe = false; /* 同点比花色: false=同点庄家胜  true=黑桃>红桃>梅花>方块 */
	}

	/*
	 * 设置规则开关 (对应服务端 GameRule.BaoZiScale/BiHuaSe)
	 */
	setRule (rule) {
		rule = rule || {};
		this.baoziOn = (rule.baoziScale == 1);
		this.biHuaSe = (rule.biHuaSe == 1);
	}

	isBaoziOn () {
		return this.baoziOn;
	}

	/*
	 * 洗牌
	 */
	washCards () {
		this.cards = [
			0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d,
			0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d,
			0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x2b, 0x2c, 0x2d,
			0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x3b, 0x3c, 0x3d
		];
		for (let i = 0; i < this.cards.length; ++i) {
			let random = Math.floor(Math.random()*this.cards.length);
			let tmp = this.cards[i];
			this.cards[i] = this.cards[random];
			this.cards[random] = tmp;
		}
	}

	/*
	 * 获取牌的花色
	 * @param card 牌id
	 * @return Number 花色值
	 */
	getCardColor (card) {
		return Math.floor(card/16);
	}

	/*
	 * 获取牌的花色名字
	 * @param card Number 牌id
	 * @return String 花色
	 */
	getCardColorName (card) {
		let colors = ['方块', '草花', '红桃', '黑桃'];
		if (card >= 0x01 && card <= 0x3d) {
			return colors[Math.floor(card/0x10)];
		}
		return null;
	}

	/*
	 * 获取牌的计算值
	 * @param card Number 牌id
	 * @return Number 值
	 */
	getCardValue (card) {
		let value = card&0x0f;
		if (value >= 10) {
			value = 0;
		}
		return value;
	}

	/*
	 * 获取牌的牌面数值
	 * @param card Number 牌id
	 * @return Number 值
	 */
	getCardNumber (card) {
		return card&0x0f;
	}

	/*
	 * 获取3张手牌
	 * @return Array 手牌
	 */
	getCards () {
		let cards = [];
		for (let i = 0; i < 3; ++i) {
			cards.push(this.cards.pop());
		}
		return cards;
	}

	/*
	 * 获取牌的类型
	 * 三公: 3张都是J/Q/K; 大三公(KKK/QQQ/JJJ)属于三公体系(文档L81), 必须先于豹子判定
	 * 豹子: 3张相同非公牌(如999/555); baoziOn=false 时按版本1基准归为普通牌型 (555=15→5点, 文档 L87/L95)
	 * 10不属于公牌 (文档 L57)
	 * @param cards Array 牌
	 * @return String 类型
	 */
	getCardsType (cards) {
		let num0 = this.getCardNumber(cards[0]);
		let num1 = this.getCardNumber(cards[1]);
		let num2 = this.getCardNumber(cards[2]);

		if (num0 > 10 && num0 <= 13 && num1 > 10 && num1 <= 13 && num2 > 10 && num2 <= 13) {
			return gameProto.cardsType.SANGONG;
		}

		let is_same = (num0 == num1 && num1 == num2);
		if (is_same) {
			if (this.baoziOn) {
				return gameProto.cardsType.BAOZI;
			}
			return gameProto.cardsType.ZHENGCHANG;
		}

		return gameProto.cardsType.ZHENGCHANG;
	}

	/*
	 * 牌型比较优先级 (枚举数值不代表大小, BAOZI=5>SANGONG=4 是错的):
	 * 三公(3) > 豹子(2) > 正常(1); 两个版本中豹子均不大于三公 (文档 L61-69/L79-84)
	 */
	typeRank (type) {
		if (type == gameProto.cardsType.SANGONG) { return 3; }
		if (type == gameProto.cardsType.BAOZI) { return 2; }
		return 1;
	}

	/*
	 * 取手牌中最大单张 (点数优先, 点数同花色大者大: 黑桃>红桃>梅花>方块)
	 */
	maxCard (cards) {
		let max = cards[0];
		for (let i = 1; i < cards.length; ++i) {
			let c = cards[i];
			if (this.getCardNumber(c) > this.getCardNumber(max) ||
				(this.getCardNumber(c) == this.getCardNumber(max) && c > max)) {
				max = c;
			}
		}
		return max;
	}

	/*
	 * 三公内部逐张从大到小比较(只比点数): KKK>QQQ>JJJ>混三公 (文档 L65/L81)
	 * KKK vs KQJ: 第1张 K=K, 第2张 K(13)>Q(12) → KKK 赢 (大三公>混三公, 不受花色影响)
	 * 逐张点数全同(如 KQJ vs KQJ 不同花色) → 花色开关, 默认同级(庄家胜)
	 */
	compareByDesc (cards1, cards2) {
		let sort_fun = (a, b) => {
			return this.getCardNumber(b) - this.getCardNumber(a);
		};
		let s1 = cards1.slice().sort(sort_fun);
		let s2 = cards2.slice().sort(sort_fun);
		for (let i = 0; i < s1.length; ++i) {
			if (this.getCardNumber(s1[i]) != this.getCardNumber(s2[i])) {
				return this.getCardNumber(s1[i]) - this.getCardNumber(s2[i]);
			}
		}
		/* 逐张点数全同: 花色开关, 默认同级(庄家胜) */
		if (this.biHuaSe) {
			return this.maxCard(cards1) - this.maxCard(cards2);
		}
		return 0;
	}

	/*
	 * 比较两幅牌的大小 (纯牌力, 与服务端 logic.go CompareCards 严格一致)
	 * 0=同级(仅正常牌型同点+同最大单张点数且未开花色时), 此时由 cards1IsBanker 裁决庄家胜
	 * @param cards1 Array 牌1
	 * @param cards2 Array 牌2
	 * @param cards1IsBanker Boolean cards1 是否为庄家 (同级时庄家胜, 文档 L75/L126)
	 * @return Number 1 cards1大, -1 cards2大, 0 同级且双方都不是庄家视角
	 */
	compareCards (cards1, cards2, cards1IsBanker) {
		let type1 = this.getCardsType(cards1);
		let type2 = this.getCardsType(cards2);
		if (type1 != type2) {
			return this.typeRank(type1) - this.typeRank(type2);
		}

		if (type1 == gameProto.cardsType.SANGONG) {
			/* 三公 vs 三公: 逐张比较 KKK>QQQ>JJJ>混三公 */
			return this.compareByDesc(cards1, cards2);
		}
		if (type1 == gameProto.cardsType.BAOZI) {
			/* 豹子 vs 豹子: 比点数 999>888>...>AAA */
			return this.getCardNumber(cards1[0]) - this.getCardNumber(cards2[0]);
		}

		/* 正常 vs 正常: 先比点数(mod10) */
		let num1 = (this.getCardValue(cards1[0])+this.getCardValue(cards1[1])+this.getCardValue(cards1[2]))%10;
		let num2 = (this.getCardValue(cards2[0])+this.getCardValue(cards2[1])+this.getCardValue(cards2[2]))%10;
		if (num1 != num2) {
			return num1 - num2;
		}

		/* 点数相同: 比最大单张点数 (文档 L74) */
		let max1 = this.maxCard(cards1);
		let max2 = this.maxCard(cards2);
		if (this.getCardNumber(max1) != this.getCardNumber(max2)) {
			return this.getCardNumber(max1) - this.getCardNumber(max2);
		}

		/* 最大单张点数仍相同: 花色开关 (文档 L76 少数规则) */
		if (this.biHuaSe) {
			return max1 - max2;
		}

		/* 同级: 庄家胜 (文档 L75 "庄闲同点,庄家赢") */
		if (cards1IsBanker) {
			return 1;
		}
		return (cards2 === undefined) ? 0 : -1;
	}

	/*
	 * 根据牌型获取倍率 (与服务端 getScale 一致)
	 * BIG: 9点3倍 8点2倍 三公4倍 豹子5倍(仅开启强化); LITTLE: 平赔1倍 (文档 L130-136)
	 * @param Array cards 手牌
	 * @param Number scaleType 翻倍类型 BIG LITTLE
	 * @return Number
	 */
	getScaleByCards (cards, scaleType) {
		let type = this.getCardsType(cards);
		if (scaleType == gameProto.scaleType.LITTLE) {
			return 1;
		}
		else {
			if (type == gameProto.cardsType.BAOZI) {
				return 5;
			}
			else if (type == gameProto.cardsType.SANGONG) {
				return 4;
			}
			else {
				let num = (this.getCardValue(cards[0])+this.getCardValue(cards[1])+this.getCardValue(cards[2]))%10;
				if (num == 9) {
					return 3;
				}
				else if (num == 8) {
					return 2;
				}
				else {
					return 1;
				}
			}
		}
	}

	/*
	 * 获取公牌个数
	 * @param Array cards
	 * @return Number
	 */
	getGongCount (cards) {
		let count = 0;
		for (let i = 0; i < cards.length; ++i) {
			if (this.getCardNumber(cards[i]) > 10) {
				++ count;
			}
		}
		return count;
	}
}

let instance = null;
module.exports = (() => {
	if (instance == null) {
		instance = new GameLogic();
	}
	return instance;
})();
